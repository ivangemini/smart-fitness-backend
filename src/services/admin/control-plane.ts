import { and, eq, isNull, sql } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import type { RepositoryDb } from '../../db/repository.js';
import { AppError } from '../../lib/errors.js';
import { createPushDeviceRegistrationStore } from '../../modules/push-delivery/registration-store.js';
import { findUserById } from '../../repositories/auth.js';
import type { AdminRole } from '../../schema/admin-control-plane.js';
import { sessions } from '../../schema/sessions.js';
import {
  getAccountControl,
  listAdminAuditEvents,
  listAdminFeatureFlags,
  listAdminRoles,
  recordAdminAuditEvent,
  setAdminFeatureFlag,
  setAdminRole,
  setUserSuspension,
  type AdminPrincipal,
} from './access-control.js';
import { assertAdminTargetControlAllowed } from './target-protection.js';

const requireUser = async (db: RepositoryDb, userId: string) => {
  const user = await findUserById(db, userId);
  if (!user || user.deletedAt) {
    throw new AppError(404, 'ADMIN_USER_NOT_FOUND', 'User not found');
  }
  return user;
};

const revokeAllUserSessions = async (
  db: RepositoryDb,
  userId: string,
): Promise<number> => {
  const now = new Date();
  const revoked = await db
    .update(sessions)
    .set({
      revokedAt: now,
      updatedAt: now,
      revision: sql`${sessions.revision} + 1`,
    })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.deletedAt),
        isNull(sessions.revokedAt),
      ),
    )
    .returning({ deviceId: sessions.deviceId });

  const pushStore = createPushDeviceRegistrationStore(db);
  for (const deviceId of new Set(revoked.map((row) => row.deviceId))) {
    await pushStore.invalidate(userId, deviceId);
  }

  return revoked.length;
};

export class AdminControlPlaneService {
  constructor(private readonly db: Database) {}

  async listRoles() {
    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      roles: await listAdminRoles(this.db),
    };
  }

  async setRole(input: {
    actor: AdminPrincipal;
    requestId: string;
    userId: string;
    role: AdminRole;
    active: boolean;
  }) {
    if (input.userId === input.actor.userId) {
      throw new AppError(
        409,
        'ADMIN_SELF_ROLE_CHANGE_FORBIDDEN',
        'An administrator cannot change their own role assignment',
      );
    }

    await requireUser(this.db, input.userId);

    await this.db.transaction(async (tx) => {
      await setAdminRole(tx, {
        userId: input.userId,
        role: input.role,
        active: input.active,
        grantedByUserId: input.actor.userId,
      });
      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'rbac.assignment.set',
        targetType: 'user',
        targetId: input.userId,
        requestId: input.requestId,
        metadata: { role: input.role, active: input.active },
      });
    });

    return { ok: true as const };
  }

  async listAudit(input: {
    limit: number;
    offset: number;
    actorRole?: AdminRole | undefined;
    outcome?: 'succeeded' | 'rejected' | 'failed' | undefined;
    action?: string | undefined;
    targetType?: string | undefined;
    targetId?: string | undefined;
    requestId?: string | undefined;
  }) {
    const events = await listAdminAuditEvents(this.db, input);
    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      limit: input.limit,
      offset: input.offset,
      events,
    };
  }

  async getAccountControl(userId: string) {
    await requireUser(this.db, userId);
    const control = await getAccountControl(this.db, userId);
    return {
      schemaVersion: 1 as const,
      userId,
      suspended: control?.suspendedAt != null,
      suspendedAt: control?.suspendedAt ?? null,
      suspensionReasonCode: control?.suspensionReasonCode ?? null,
      updatedAt: control?.updatedAt ?? null,
    };
  }

  async setSuspension(input: {
    actor: AdminPrincipal;
    requestId: string;
    userId: string;
    suspended: boolean;
    bootstrapEmails: readonly string[];
    reasonCode?: string;
  }) {
    if (input.userId === input.actor.userId) {
      throw new AppError(
        409,
        'ADMIN_SELF_SUSPENSION_FORBIDDEN',
        'An administrator cannot suspend their own account',
      );
    }

    const targetUser = await requireUser(this.db, input.userId);
    await assertAdminTargetControlAllowed(this.db, {
      actor: input.actor,
      targetUserId: input.userId,
      targetEmail: targetUser.email,
      bootstrapEmails: input.bootstrapEmails,
    });

    const revokedSessions = await this.db.transaction(async (tx) => {
      await setUserSuspension(tx, {
        userId: input.userId,
        suspended: input.suspended,
        actorUserId: input.actor.userId,
        ...(input.reasonCode === undefined
          ? {}
          : { reasonCode: input.reasonCode }),
      });

      const revoked = input.suspended
        ? await revokeAllUserSessions(tx, input.userId)
        : 0;

      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: input.suspended
          ? 'user.suspension.enable'
          : 'user.suspension.disable',
        targetType: 'user',
        targetId: input.userId,
        requestId: input.requestId,
        metadata: {
          reasonCode: input.suspended
            ? (input.reasonCode ?? 'admin_action')
            : null,
          revokedSessions: revoked,
        },
      });

      return revoked;
    });

    return { ok: true as const, revokedSessions };
  }

  async revokeSessions(input: {
    actor: AdminPrincipal;
    requestId: string;
    userId: string;
    bootstrapEmails: readonly string[];
  }) {
    if (input.userId === input.actor.userId) {
      throw new AppError(
        409,
        'ADMIN_SELF_SESSION_REVOKE_FORBIDDEN',
        'Use normal account session controls for the current administrator',
      );
    }

    const targetUser = await requireUser(this.db, input.userId);
    await assertAdminTargetControlAllowed(this.db, {
      actor: input.actor,
      targetUserId: input.userId,
      targetEmail: targetUser.email,
      bootstrapEmails: input.bootstrapEmails,
    });

    const revokedSessions = await this.db.transaction(async (tx) => {
      const revoked = await revokeAllUserSessions(tx, input.userId);
      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'session.revoke_all',
        targetType: 'user',
        targetId: input.userId,
        requestId: input.requestId,
        metadata: { revokedSessions: revoked },
      });
      return revoked;
    });

    return { ok: true as const, revokedSessions };
  }

  async listFeatureFlags() {
    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      flags: await listAdminFeatureFlags(this.db),
    };
  }

  async setFeatureFlag(input: {
    actor: AdminPrincipal;
    requestId: string;
    key: string;
    enabled: boolean;
    description?: string | null;
  }) {
    await this.db.transaction(async (tx) => {
      await setAdminFeatureFlag(tx, {
        key: input.key,
        enabled: input.enabled,
        actorUserId: input.actor.userId,
        ...(input.description === undefined
          ? {}
          : { description: input.description }),
      });
      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'feature_flag.set',
        targetType: 'feature_flag',
        targetId: input.key,
        requestId: input.requestId,
        metadata: { enabled: input.enabled },
      });
    });

    return { ok: true as const };
  }
}
