import { randomUUID } from 'node:crypto';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  createJwt,
  hashToken,
  verifyJwt,
  type JwtClaims,
} from '../../lib/jwt.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import {
  loadAuthSettings,
  type AuthSettings,
} from '../../lib/auth-settings.js';
import {
  createDevice,
  createSession,
  createUser,
  deleteUserPermanently,
  findActiveSessionByRefreshHash,
  findSessionById,
  findUserByEmail,
  findUserById,
  revokeAllSessions as revokeAllSessionsRepo,
  revokeSession,
  rotateRefreshToken,
  touchDevice,
  updateUserPassword,
} from '../../repositories/auth.js';
import type { DeviceRow } from '../../schema/devices.js';
import type { SessionRow } from '../../schema/sessions.js';
import type { UserRow } from '../../schema/users.js';
import { requireAccountActive } from './account-access.js';

export type AuthDeviceInput = {
  deviceName: string;
  platform: string;
  appVersion: string;
};

export type RegisterInput = AuthDeviceInput & {
  email: string;
  password: string;
  displayName?: string | null;
  avatarUrl?: string | null;
};

export type LoginInput = AuthDeviceInput & {
  email: string;
  password: string;
};

export type RefreshInput = {
  refreshToken: string;
};

export type DeleteAccountInput = {
  userId: string;
  password: string;
};

export type ChangePasswordInput = {
  userId: string;
  currentPassword: string;
  newPassword: string;
};

export type AuthResult = {
  user: UserRow;
  device: DeviceRow;
  session: SessionRow;
  accessToken: string;
  refreshToken: string;
};

export type AuthContext = {
  user: UserRow;
  device: DeviceRow;
  session: SessionRow;
  accessToken: string;
};

export type AuthServiceOptions = {
  beforeDeleteAccount?: (userId: string) => Promise<void>;
};

export type AuthService = {
  register: (input: RegisterInput) => Promise<AuthResult>;
  login: (input: LoginInput) => Promise<AuthResult>;
  refresh: (input: RefreshInput) => Promise<AuthResult>;
  authenticate: (accessToken: string) => Promise<AuthContext>;
  logout: (sessionId: string) => Promise<void>;
  revokeAllSessions: (userId: string) => Promise<number>;
  changePassword: (input: ChangePasswordInput) => Promise<void>;
  deleteAccount: (input: DeleteAccountInput) => Promise<void>;
};

const toDate = (secondsFromNow: number): Date =>
  new Date(Date.now() + secondsFromNow * 1000);

const issueTokenPair = (
  settings: AuthSettings,
  userId: string,
  sessionId: string,
  deviceId: string,
) => {
  const accessToken = createJwt({
    secret: settings.accessTokenSecret,
    type: 'access',
    subject: userId,
    sessionId,
    deviceId,
    issuer: settings.issuer,
    audience: settings.audience,
    ttlSeconds: settings.accessTokenTtlSeconds,
  });

  const refreshToken = createJwt({
    secret: settings.refreshTokenSecret,
    type: 'refresh',
    subject: userId,
    sessionId,
    deviceId,
    issuer: settings.issuer,
    audience: settings.audience,
    ttlSeconds: settings.refreshTokenTtlSeconds,
  });

  return {
    accessToken,
    refreshToken,
    refreshTokenHash: hashToken(refreshToken),
    refreshExpiresAt: toDate(settings.refreshTokenTtlSeconds),
  };
};

const requireUser = async (db: Database, userId: string): Promise<UserRow> => {
  const user = await findUserById(db, userId);
  if (!user || user.deletedAt) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid token');
  }
  await requireAccountActive(db, user.id);
  return user;
};

const requireSession = async (
  db: Database,
  claims: JwtClaims,
  refreshTokenHash: string,
): Promise<SessionRow> => {
  const session = await findActiveSessionByRefreshHash(db, refreshTokenHash);
  if (
    !session ||
    session.id !== claims.sid ||
    session.userId !== claims.sub ||
    session.deviceId !== claims.did
  ) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid refresh token');
  }
  if (session.revokedAt) {
    throw new AppError(401, 'AUTH_SESSION_REVOKED', 'Session has been revoked');
  }
  if (session.expiresAt.getTime() <= Date.now()) {
    throw new AppError(401, 'AUTH_TOKEN_EXPIRED', 'Refresh token has expired');
  }
  return session;
};

export const createAuthService = (
  db: Database,
  settings: AuthSettings = loadAuthSettings(),
  options: AuthServiceOptions = {},
): AuthService => ({
  register: async (input: RegisterInput): Promise<AuthResult> => {
    const user = await createUser(db, {
      email: input.email,
      passwordHash: await hashPassword(input.password),
      displayName: input.displayName ?? null,
      avatarUrl: input.avatarUrl ?? null,
    });

    const device = await createDevice(db, {
      userId: user.id,
      deviceName: input.deviceName,
      platform: input.platform,
      appVersion: input.appVersion,
    });

    const sessionId = randomUUID();
    const tokens = issueTokenPair(settings, user.id, sessionId, device.id);
    const session = await createSession(db, {
      id: sessionId,
      userId: user.id,
      deviceId: device.id,
      refreshTokenHash: tokens.refreshTokenHash,
      expiresAt: tokens.refreshExpiresAt,
    });

    return {
      user,
      device,
      session,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  },

  login: async (input: LoginInput): Promise<AuthResult> => {
    const user = await findUserByEmail(db, input.email);
    if (!user || user.deletedAt) {
      throw new AppError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      throw new AppError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }

    await requireAccountActive(db, user.id);

    const device = await createDevice(db, {
      userId: user.id,
      deviceName: input.deviceName,
      platform: input.platform,
      appVersion: input.appVersion,
    });

    const sessionId = randomUUID();
    const tokens = issueTokenPair(settings, user.id, sessionId, device.id);
    const session = await createSession(db, {
      id: sessionId,
      userId: user.id,
      deviceId: device.id,
      refreshTokenHash: tokens.refreshTokenHash,
      expiresAt: tokens.refreshExpiresAt,
    });

    return {
      user,
      device,
      session,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  },

  refresh: async ({ refreshToken }: RefreshInput): Promise<AuthResult> => {
    let claims: JwtClaims;
    try {
      claims = verifyJwt(refreshToken, settings.refreshTokenSecret, 'refresh');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid token';
      if (message === 'JWT expired') {
        throw new AppError(
          401,
          'AUTH_TOKEN_EXPIRED',
          'Refresh token has expired',
        );
      }
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid refresh token');
    }

    const presentedRefreshTokenHash = hashToken(refreshToken);
    const session = await requireSession(db, claims, presentedRefreshTokenHash);
    const user = await requireUser(db, session.userId);
    const device = await touchDevice(db, session.deviceId);
    if (!device) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid refresh token');
    }

    const tokens = issueTokenPair(settings, user.id, session.id, device.id);
    const updatedSession = await rotateRefreshToken(db, session.id, {
      refreshTokenHash: tokens.refreshTokenHash,
      expiresAt: tokens.refreshExpiresAt,
      expectedRefreshTokenHash: presentedRefreshTokenHash,
      expectedRevision: session.revision,
    });

    return {
      user,
      device,
      session: updatedSession,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  },

  authenticate: async (accessToken: string): Promise<AuthContext> => {
    let claims: JwtClaims;
    try {
      claims = verifyJwt(accessToken, settings.accessTokenSecret, 'access');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid token';
      if (message === 'JWT expired') {
        throw new AppError(
          401,
          'AUTH_TOKEN_EXPIRED',
          'Access token has expired',
        );
      }
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const session = await findSessionById(db, claims.sid);
    if (
      !session ||
      session.userId !== claims.sub ||
      session.deviceId !== claims.did
    ) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }
    if (session.revokedAt) {
      throw new AppError(
        401,
        'AUTH_SESSION_REVOKED',
        'Session has been revoked',
      );
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new AppError(401, 'AUTH_TOKEN_EXPIRED', 'Access token has expired');
    }

    const user = await requireUser(db, session.userId);
    const device = await touchDevice(db, session.deviceId);
    if (!device) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    return { user, device, session, accessToken };
  },

  logout: async (sessionId: string): Promise<void> => {
    await revokeSession(db, sessionId);
  },

  revokeAllSessions: async (userId: string): Promise<number> =>
    revokeAllSessionsRepo(db, userId),

  changePassword: async ({
    userId,
    currentPassword,
    newPassword,
  }: ChangePasswordInput): Promise<void> => {
    const user = await requireUser(db, userId);
    if (!(await verifyPassword(user.passwordHash, currentPassword))) {
      throw new AppError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }
    if (await verifyPassword(user.passwordHash, newPassword)) {
      throw new AppError(
        400,
        'AUTH_PASSWORD_UNCHANGED',
        'New password must be different from the current password',
      );
    }

    await updateUserPassword(db, userId, await hashPassword(newPassword));
    await revokeAllSessionsRepo(db, userId);
  },

  deleteAccount: async ({
    userId,
    password,
  }: DeleteAccountInput): Promise<void> => {
    const user = await requireUser(db, userId);
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new AppError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }
    await options.beforeDeleteAccount?.(userId);
    await deleteUserPermanently(db, userId);
  },
});
