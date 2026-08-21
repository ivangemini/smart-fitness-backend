import { and, desc, eq } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import {
  adminAccountControls,
  adminAuditEvents,
  adminFeatureFlags,
  adminRoleAssignments,
  type AdminAuditMetadata,
  type AdminRole,
} from '../../schema/admin-control-plane.js';

export const adminPermissions = [
  'admin.read',
  'admin.users.suspend',
  'admin.sessions.revoke',
  'admin.moderation.write',
  'admin.delivery.write',
  'admin.sync.write',
  'admin.privacy.write',
  'admin.knowledge.write',
  'admin.feature_flags.write',
  'admin.rbac.manage',
  'admin.audit.read',
] as const;

export type AdminPermission = (typeof adminPermissions)[number];

const rolePermissions: Record<AdminRole, readonly AdminPermission[]> = {
  owner: adminPermissions,
  admin: [
    'admin.read',
    'admin.users.suspend',
    'admin.sessions.revoke',
    'admin.moderation.write',
    'admin.delivery.write',
    'admin.sync.write',
    'admin.privacy.write',
    'admin.knowledge.write',
    'admin.feature_flags.write',
    'admin.audit.read',
  ],
  moderator: ['admin.read', 'admin.moderation.write', 'admin.audit.read'],
  support: [
    'admin.read',
    'admin.users.suspend',
    'admin.sessions.revoke',
    'admin.privacy.write',
    'admin.audit.read',
  ],
  editor: ['admin.read', 'admin.knowledge.write', 'admin.audit.read'],
};

export type AdminPrincipal = {
  userId: string;
  email: string;
  role: AdminRole;
  permissions: readonly AdminPermission[];
  source: 'bootstrap' | 'persisted';
};

const normalizeEmail = (value: string): string => value.trim().toLowerCase();

export const isBootstrapAdminEmail = (
  email: string,
  allowedEmails: readonly string[],
): boolean => {
  const normalizedEmail = normalizeEmail(email);
  return allowedEmails.some(
    (allowedEmail) => normalizeEmail(allowedEmail) === normalizedEmail,
  );
};

export const permissionsForRole = (
  role: AdminRole,
): readonly AdminPermission[] => rolePermissions[role];

export const hasAdminPermission = (
  principal: AdminPrincipal,
  permission: AdminPermission,
): boolean => principal.permissions.includes(permission);

export const resolveAdminPrincipal = async (
  db: Database,
  input: {
    userId: string;
    email: string;
    bootstrapEmails: readonly string[];
  },
): Promise<AdminPrincipal | null> => {
  if (isBootstrapAdminEmail(input.email, input.bootstrapEmails)) {
    return {
      userId: input.userId,
      email: input.email,
      role: 'owner',
      permissions: rolePermissions.owner,
      source: 'bootstrap',
    };
  }

  const [assignment] = await db
    .select({
      role: adminRoleAssignments.role,
      active: adminRoleAssignments.active,
    })
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.userId, input.userId))
    .limit(1);

  if (!assignment?.active) return null;

  return {
    userId: input.userId,
    email: input.email,
    role: assignment.role,
    permissions: permissionsForRole(assignment.role),
    source: 'persisted',
  };
};

export const setAdminRole = async (
  db: Database,
  input: {
    userId: string;
    role: AdminRole;
    active: boolean;
    grantedByUserId: string;
  },
): Promise<void> => {
  const now = new Date();
  await db
    .insert(adminRoleAssignments)
    .values({
      userId: input.userId,
      role: input.role,
      active: input.active,
      grantedByUserId: input.grantedByUserId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: adminRoleAssignments.userId,
      set: {
        role: input.role,
        active: input.active,
        grantedByUserId: input.grantedByUserId,
        updatedAt: now,
      },
    });
};

export const listAdminRoles = async (db: Database) =>
  db
    .select({
      userId: adminRoleAssignments.userId,
      role: adminRoleAssignments.role,
      active: adminRoleAssignments.active,
      grantedByUserId: adminRoleAssignments.grantedByUserId,
      createdAt: adminRoleAssignments.createdAt,
      updatedAt: adminRoleAssignments.updatedAt,
    })
    .from(adminRoleAssignments)
    .orderBy(desc(adminRoleAssignments.updatedAt), adminRoleAssignments.userId);

export const recordAdminAuditEvent = async (
  db: Database,
  input: {
    actor: AdminPrincipal;
    action: string;
    targetType: string;
    targetId?: string | null;
    outcome?: 'succeeded' | 'rejected' | 'failed';
    requestId: string;
    metadata?: AdminAuditMetadata;
  },
): Promise<void> => {
  await db.insert(adminAuditEvents).values({
    actorUserId: input.actor.userId,
    actorRole: input.actor.role,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId ?? null,
    outcome: input.outcome ?? 'succeeded',
    requestId: input.requestId,
    metadata: input.metadata ?? {},
  });
};

export const listAdminAuditEvents = async (
  db: Database,
  input: { limit: number; offset: number },
) =>
  db
    .select({
      id: adminAuditEvents.id,
      actorUserId: adminAuditEvents.actorUserId,
      actorRole: adminAuditEvents.actorRole,
      action: adminAuditEvents.action,
      targetType: adminAuditEvents.targetType,
      targetId: adminAuditEvents.targetId,
      outcome: adminAuditEvents.outcome,
      requestId: adminAuditEvents.requestId,
      metadata: adminAuditEvents.metadata,
      createdAt: adminAuditEvents.createdAt,
    })
    .from(adminAuditEvents)
    .orderBy(desc(adminAuditEvents.createdAt), desc(adminAuditEvents.id))
    .limit(input.limit)
    .offset(input.offset);

export const getAccountControl = async (db: Database, userId: string) => {
  const [control] = await db
    .select()
    .from(adminAccountControls)
    .where(eq(adminAccountControls.userId, userId))
    .limit(1);
  return control ?? null;
};

export const isUserSuspended = async (
  db: Database,
  userId: string,
): Promise<boolean> => {
  const [control] = await db
    .select({ suspendedAt: adminAccountControls.suspendedAt })
    .from(adminAccountControls)
    .where(
      and(
        eq(adminAccountControls.userId, userId),
        // Keep the comparison in SQL via the nullable projection above.
      ),
    )
    .limit(1);
  return control?.suspendedAt !== null && control?.suspendedAt !== undefined;
};

export const setUserSuspension = async (
  db: Database,
  input: {
    userId: string;
    suspended: boolean;
    actorUserId: string;
    reasonCode?: string;
  },
): Promise<void> => {
  const now = new Date();
  await db
    .insert(adminAccountControls)
    .values({
      userId: input.userId,
      suspendedAt: input.suspended ? now : null,
      suspendedByUserId: input.suspended ? input.actorUserId : null,
      suspensionReasonCode: input.suspended
        ? (input.reasonCode ?? 'admin_action')
        : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: adminAccountControls.userId,
      set: {
        suspendedAt: input.suspended ? now : null,
        suspendedByUserId: input.suspended ? input.actorUserId : null,
        suspensionReasonCode: input.suspended
          ? (input.reasonCode ?? 'admin_action')
          : null,
        updatedAt: now,
      },
    });
};

export const listAdminFeatureFlags = async (db: Database) =>
  db
    .select({
      key: adminFeatureFlags.key,
      enabled: adminFeatureFlags.enabled,
      description: adminFeatureFlags.description,
      updatedByUserId: adminFeatureFlags.updatedByUserId,
      updatedAt: adminFeatureFlags.updatedAt,
    })
    .from(adminFeatureFlags)
    .orderBy(adminFeatureFlags.key);

export const setAdminFeatureFlag = async (
  db: Database,
  input: {
    key: string;
    enabled: boolean;
    description?: string | null;
    actorUserId: string;
  },
): Promise<void> => {
  const now = new Date();
  await db
    .insert(adminFeatureFlags)
    .values({
      key: input.key,
      enabled: input.enabled,
      description: input.description ?? null,
      updatedByUserId: input.actorUserId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: adminFeatureFlags.key,
      set: {
        enabled: input.enabled,
        description: input.description ?? null,
        updatedByUserId: input.actorUserId,
        updatedAt: now,
      },
    });
};
