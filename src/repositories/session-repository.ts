import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  assertNonEmptyString,
  ConflictRepositoryError,
  NotFoundRepositoryError,
  UnauthorizedRepositoryError,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { devices } from '../schema/devices.js';
import { sessions, type SessionRow } from '../schema/sessions.js';

export type CreateSessionInput = {
  id: string;
  userId: string;
  deviceId: string;
  refreshTokenHash: string;
  expiresAt: Date;
};

export type RotateRefreshTokenInput = {
  refreshTokenHash: string;
  expiresAt: Date;
  expectedRefreshTokenHash?: string;
  expectedRevision?: number | bigint;
};

export type RevokeSessionInput = {
  expectedRevision?: number | bigint;
};

export type SessionDeviceRecord = {
  id: string;
  userId: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  appVersion: string;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export class SessionRepository extends BaseRepository {
  async createSession(input: CreateSessionInput): Promise<SessionRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(sessions)
        .values({
          id: assertNonEmptyString(input.id, 'id'),
          userId: assertNonEmptyString(input.userId, 'userId'),
          deviceId: assertNonEmptyString(input.deviceId, 'deviceId'),
          refreshTokenHash: assertNonEmptyString(
            input.refreshTokenHash,
            'refreshTokenHash',
          ),
          expiresAt: input.expiresAt,
          revokedAt: null,
          updatedAt: new Date(),
        })
        .returning();

      return this.requireRow(
        row,
        new ValidationRepositoryError('Failed to create session', {
          id: input.id,
        }),
      );
    }, 'Failed to create session');
  }

  async getSession(sessionId: string): Promise<SessionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load session');
  }

  async listActiveForUser(userId: string): Promise<SessionDeviceRecord[]> {
    return this.execute(
      () =>
        this.db
          .select({
            id: sessions.id,
            userId: sessions.userId,
            deviceId: sessions.deviceId,
            deviceName: devices.deviceName,
            platform: devices.platform,
            appVersion: devices.appVersion,
            lastSeenAt: devices.lastSeenAt,
            expiresAt: sessions.expiresAt,
            revokedAt: sessions.revokedAt,
            createdAt: sessions.createdAt,
            updatedAt: sessions.updatedAt,
          })
          .from(sessions)
          .innerJoin(devices, eq(devices.id, sessions.deviceId))
          .where(
            and(
              eq(sessions.userId, assertNonEmptyString(userId, 'userId')),
              isNull(sessions.deletedAt),
              isNull(sessions.revokedAt),
              gt(sessions.expiresAt, new Date()),
            ),
          )
          .orderBy(desc(devices.lastSeenAt), desc(sessions.createdAt)),
      'Failed to list active sessions',
    );
  }

  async findByRefreshTokenHash(
    refreshTokenHash: string,
  ): Promise<SessionRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(sessions)
        .where(eq(sessions.refreshTokenHash, refreshTokenHash))
        .limit(1);
      return row ?? null;
    }, 'Failed to load session by refresh token hash');
  }

  async rotateRefreshToken(
    sessionId: string,
    input: RotateRefreshTokenInput,
  ): Promise<SessionRow> {
    return this.execute(async () => {
      const expectedRevision = this.asBigInt(input.expectedRevision);
      const current = await this.getSession(sessionId);
      if (!current) {
        throw new NotFoundRepositoryError('Session not found', { sessionId });
      }

      if (current.revokedAt || current.deletedAt) {
        throw new UnauthorizedRepositoryError('Session has been revoked', {
          sessionId,
        });
      }

      const expectedRefreshTokenHash =
        input.expectedRefreshTokenHash === undefined
          ? undefined
          : assertNonEmptyString(
              input.expectedRefreshTokenHash,
              'expectedRefreshTokenHash',
            );

      if (
        expectedRefreshTokenHash !== undefined &&
        current.refreshTokenHash !== expectedRefreshTokenHash
      ) {
        throw new UnauthorizedRepositoryError(
          'Refresh token has already been rotated',
          {
            sessionId,
          },
        );
      }

      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      ) {
        throw new ConflictRepositoryError('Session revision conflict', {
          sessionId,
          expectedRevision: expectedRevision.toString(),
          actualRevision: current.revision.toString(),
        });
      }

      const conditions = [
        eq(sessions.id, sessionId),
        isNull(sessions.deletedAt),
        isNull(sessions.revokedAt),
      ];
      if (expectedRevision !== undefined) {
        conditions.push(eq(sessions.revision, expectedRevision));
      }
      if (expectedRefreshTokenHash !== undefined) {
        conditions.push(
          eq(sessions.refreshTokenHash, expectedRefreshTokenHash),
        );
      }

      const [row] = await this.db
        .update(sessions)
        .set({
          refreshTokenHash: assertNonEmptyString(
            input.refreshTokenHash,
            'refreshTokenHash',
          ),
          expiresAt: input.expiresAt,
          updatedAt: new Date(),
          revision: sql`${sessions.revision} + 1`,
        })
        .where(and(...conditions))
        .returning();

      return this.requireRow(
        row,
        expectedRefreshTokenHash !== undefined
          ? new UnauthorizedRepositoryError(
              'Refresh token has already been rotated',
              { sessionId },
            )
          : expectedRevision !== undefined
            ? new ConflictRepositoryError('Session revision conflict', {
                sessionId,
                expectedRevision: expectedRevision.toString(),
              })
            : new NotFoundRepositoryError('Session not found', { sessionId }),
      );
    }, 'Failed to rotate refresh token');
  }

  async revokeSession(
    sessionId: string,
    input: RevokeSessionInput = {},
  ): Promise<SessionRow> {
    return this.execute(async () => {
      const expectedRevision = this.asBigInt(input.expectedRevision);
      const current = await this.getSession(sessionId);
      if (!current) {
        throw new NotFoundRepositoryError('Session not found', { sessionId });
      }

      if (current.revokedAt) {
        return current;
      }

      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      ) {
        throw new ConflictRepositoryError('Session revision conflict', {
          sessionId,
          expectedRevision: expectedRevision.toString(),
          actualRevision: current.revision.toString(),
        });
      }

      const conditions = [
        eq(sessions.id, sessionId),
        isNull(sessions.deletedAt),
        isNull(sessions.revokedAt),
      ];
      if (expectedRevision !== undefined) {
        conditions.push(eq(sessions.revision, expectedRevision));
      }

      const [row] = await this.db
        .update(sessions)
        .set({
          revokedAt: new Date(),
          updatedAt: new Date(),
          revision: sql`${sessions.revision} + 1`,
        })
        .where(and(...conditions))
        .returning();

      return this.requireRow(
        row,
        expectedRevision !== undefined
          ? new ConflictRepositoryError('Session revision conflict', {
              sessionId,
              expectedRevision: expectedRevision.toString(),
            })
          : new NotFoundRepositoryError('Session not found', { sessionId }),
      );
    }, 'Failed to revoke session');
  }

  async revokeAllSessions(userId: string): Promise<number> {
    return this.execute(async () => {
      const rows = await this.db
        .update(sessions)
        .set({
          revokedAt: new Date(),
          updatedAt: new Date(),
          revision: sql`${sessions.revision} + 1`,
        })
        .where(
          and(
            eq(sessions.userId, userId),
            isNull(sessions.deletedAt),
            isNull(sessions.revokedAt),
          ),
        )
        .returning({ id: sessions.id });

      return rows.length;
    }, 'Failed to revoke all sessions');
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionId: string,
  ): Promise<number> {
    return this.execute(async () => {
      const rows = await this.db
        .update(sessions)
        .set({
          revokedAt: new Date(),
          updatedAt: new Date(),
          revision: sql`${sessions.revision} + 1`,
        })
        .where(
          and(
            eq(sessions.userId, assertNonEmptyString(userId, 'userId')),
            ne(
              sessions.id,
              assertNonEmptyString(currentSessionId, 'currentSessionId'),
            ),
            isNull(sessions.deletedAt),
            isNull(sessions.revokedAt),
          ),
        )
        .returning({ id: sessions.id });

      return rows.length;
    }, 'Failed to revoke other sessions');
  }
}
