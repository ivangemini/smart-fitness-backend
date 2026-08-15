import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '../../lib/errors.js';
import type { AuthSettings } from '../../lib/auth-settings.js';
import { createJwt, hashToken } from '../../lib/jwt.js';
import type { DeviceRow } from '../../schema/devices.js';
import type { SessionRow } from '../../schema/sessions.js';
import type { UserRow } from '../../schema/users.js';

const repositoryMocks = vi.hoisted(() => ({
  createDevice: vi.fn(),
  createSession: vi.fn(),
  createUser: vi.fn(),
  deleteUserPermanently: vi.fn(),
  findActiveSessionByRefreshHash: vi.fn(),
  findSessionById: vi.fn(),
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
  revokeAllSessions: vi.fn(),
  revokeSession: vi.fn(),
  rotateRefreshToken: vi.fn(),
  touchDevice: vi.fn(),
  updateUserPassword: vi.fn(),
  normalizeEmail: vi.fn((email: string) => email.trim().toLowerCase()),
}));

vi.mock('../../repositories/auth.js', () => repositoryMocks);

const { createAuthService } = await import('./auth-service.js');

const settings: AuthSettings = {
  accessTokenSecret: 'access-secret-for-refresh-rotation-tests',
  refreshTokenSecret: 'refresh-secret-for-refresh-rotation-tests',
  accessTokenTtlSeconds: 15 * 60,
  refreshTokenTtlSeconds: 30 * 24 * 60 * 60,
  issuer: 'smart-fitness-backend-test',
  audience: 'smart-fitness-backend-test',
};

const user: UserRow = {
  id: 'user-1',
  email: 'user@example.com',
  passwordHash: 'password-hash',
  displayName: null,
  avatarUrl: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  deletedAt: null,
};

const device: DeviceRow = {
  id: 'device-1',
  userId: user.id,
  deviceName: 'iPhone',
  platform: 'ios',
  appVersion: '1.0.0',
  lastSeenAt: new Date('2026-01-01T00:00:00.000Z'),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  deletedAt: null,
};

const createSessionRow = (refreshTokenHash: string): SessionRow => ({
  id: 'session-1',
  userId: user.id,
  deviceId: device.id,
  refreshTokenHash,
  expiresAt: new Date('2030-01-01T00:00:00.000Z'),
  revokedAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  deletedAt: null,
  revision: 7n,
});

const createRefreshToken = (): string =>
  createJwt({
    secret: settings.refreshTokenSecret,
    type: 'refresh',
    subject: user.id,
    sessionId: 'session-1',
    deviceId: device.id,
    issuer: settings.issuer,
    audience: settings.audience,
    ttlSeconds: settings.refreshTokenTtlSeconds,
  });

describe('AuthService refresh token rotation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses CAS predicates from the presented refresh token hash and observed session revision', async () => {
    const refreshToken = createRefreshToken();
    const presentedRefreshTokenHash = hashToken(refreshToken);
    const session = createSessionRow(presentedRefreshTokenHash);
    const db = {} as never;

    repositoryMocks.findActiveSessionByRefreshHash.mockResolvedValue(session);
    repositoryMocks.findUserById.mockResolvedValue(user);
    repositoryMocks.touchDevice.mockResolvedValue(device);
    repositoryMocks.rotateRefreshToken.mockImplementation(
      async (_db, _sessionId, input: { refreshTokenHash: string; expiresAt: Date }) => ({
        ...session,
        refreshTokenHash: input.refreshTokenHash,
        expiresAt: input.expiresAt,
        revision: 8n,
      }),
    );

    const result = await createAuthService(db, settings).refresh({ refreshToken });

    expect(repositoryMocks.findActiveSessionByRefreshHash).toHaveBeenCalledWith(
      db,
      presentedRefreshTokenHash,
    );
    expect(repositoryMocks.rotateRefreshToken).toHaveBeenCalledWith(
      db,
      session.id,
      expect.objectContaining({
        expectedRefreshTokenHash: presentedRefreshTokenHash,
        expectedRevision: session.revision,
      }),
    );
    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
  });

  it('does not return usable credentials when CAS rotation rejects a replayed refresh token', async () => {
    const refreshToken = createRefreshToken();
    const presentedRefreshTokenHash = hashToken(refreshToken);
    const session = createSessionRow(presentedRefreshTokenHash);

    repositoryMocks.findActiveSessionByRefreshHash.mockResolvedValue(session);
    repositoryMocks.findUserById.mockResolvedValue(user);
    repositoryMocks.touchDevice.mockResolvedValue(device);
    repositoryMocks.rotateRefreshToken.mockRejectedValue(
      new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid refresh token'),
    );

    await expect(
      createAuthService({} as never, settings).refresh({ refreshToken }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });
});
