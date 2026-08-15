import type { RepositoryDb } from '../db/repository.js';
import { AppError } from '../lib/errors.js';
import {
  ConflictRepositoryError,
  NotFoundRepositoryError,
  RepositoryError,
  UnauthorizedRepositoryError,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { createRepositoryLayer, normalizeEmail } from './index.js';

import type { DeviceRow } from '../schema/devices.js';
import type { SessionRow } from '../schema/sessions.js';
import type { UserRow } from '../schema/users.js';
import type {
  RotateRefreshTokenInput,
  SessionDeviceRecord,
} from './session-repository.js';

export type DbClient = RepositoryDb;

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  displayName?: string | null;
  avatarUrl?: string | null;
};

export type CreateDeviceInput = {
  userId: string;
  deviceName: string;
  platform: string;
  appVersion: string;
};

export type CreateSessionInput = {
  id: string;
  userId: string;
  deviceId: string;
  refreshTokenHash: string;
  expiresAt: Date;
};

const repositories = (db: RepositoryDb) => createRepositoryLayer(db);

const mapToAppError = (error: unknown): never => {
  if (error instanceof AppError) {
    throw error;
  }

  if (error instanceof ValidationRepositoryError) {
    throw new AppError(
      400,
      'DATABASE_VALIDATION_ERROR',
      error.message,
      error.details,
    );
  }

  if (error instanceof UnauthorizedRepositoryError) {
    throw new AppError(
      401,
      'DATABASE_UNAUTHORIZED',
      error.message,
      error.details,
    );
  }

  if (error instanceof ConflictRepositoryError) {
    throw new AppError(
      409,
      'AUTH_EMAIL_ALREADY_EXISTS',
      'Email is already registered',
    );
  }

  if (error instanceof NotFoundRepositoryError) {
    throw new AppError(404, 'DATABASE_NOT_FOUND', error.message, error.details);
  }

  if (error instanceof RepositoryError) {
    throw new AppError(500, 'DATABASE_ERROR', error.message, error.details);
  }

  throw new AppError(500, 'DATABASE_ERROR', 'Unexpected repository failure');
};

const mapRefreshRotationError = (error: unknown): never => {
  if (
    error instanceof UnauthorizedRepositoryError ||
    error instanceof ConflictRepositoryError
  ) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid refresh token');
  }

  return mapToAppError(error);
};

export const findUserByEmail = async (
  db: DbClient,
  email: string,
): Promise<UserRow | null> =>
  repositories(db).users.getByEmail(email, { includeDeleted: true });

export const findUserById = async (
  db: DbClient,
  userId: string,
): Promise<UserRow | null> =>
  repositories(db).users.getById(userId, { includeDeleted: true });

export const createUser = async (
  db: DbClient,
  input: CreateUserInput,
): Promise<UserRow> => {
  try {
    return await repositories(db).users.createUser(input);
  } catch (error) {
    return mapToAppError(error);
  }
};

export const updateUserPassword = async (
  db: DbClient,
  userId: string,
  passwordHash: string,
): Promise<UserRow> => {
  try {
    return await repositories(db).users.update(userId, { passwordHash });
  } catch (error) {
    return mapToAppError(error);
  }
};

export const deleteUserPermanently = async (
  db: DbClient,
  userId: string,
): Promise<UserRow> => {
  try {
    return await repositories(db).users.hardDelete(userId);
  } catch (error) {
    return mapToAppError(error);
  }
};

export const createDevice = async (
  db: DbClient,
  input: CreateDeviceInput,
): Promise<DeviceRow> => {
  try {
    return await repositories(db).devices.registerDevice(input);
  } catch (error) {
    return mapToAppError(error);
  }
};

export const touchDevice = async (
  db: DbClient,
  deviceId: string,
  appVersion?: string,
): Promise<DeviceRow | null> => {
  try {
    return await repositories(db).devices.updateLastSeen(deviceId, {
      ...(appVersion !== undefined ? { appVersion } : {}),
    });
  } catch (error) {
    if (error instanceof NotFoundRepositoryError) {
      return null;
    }
    return mapToAppError(error);
  }
};

export const createSession = async (
  db: DbClient,
  input: CreateSessionInput,
): Promise<SessionRow> => {
  try {
    return await repositories(db).sessions.createSession(input);
  } catch (error) {
    return mapToAppError(error);
  }
};

export const findSessionById = async (
  db: DbClient,
  sessionId: string,
): Promise<SessionRow | null> =>
  repositories(db).sessions.getSession(sessionId);

export const listActiveSessions = async (
  db: DbClient,
  userId: string,
): Promise<SessionDeviceRecord[]> => {
  try {
    return await repositories(db).sessions.listActiveForUser(userId);
  } catch (error) {
    return mapToAppError(error);
  }
};

export const findActiveSessionByRefreshHash = async (
  db: DbClient,
  refreshTokenHash: string,
): Promise<SessionRow | null> =>
  repositories(db).sessions.findByRefreshTokenHash(refreshTokenHash);

export const rotateRefreshToken = async (
  db: DbClient,
  sessionId: string,
  input: RotateRefreshTokenInput,
): Promise<SessionRow> => {
  try {
    return await repositories(db).sessions.rotateRefreshToken(sessionId, input);
  } catch (error) {
    return mapRefreshRotationError(error);
  }
};

export const revokeSession = async (
  db: DbClient,
  sessionId: string,
): Promise<SessionRow | null> => {
  try {
    return await repositories(db).sessions.revokeSession(sessionId);
  } catch (error) {
    if (error instanceof NotFoundRepositoryError) {
      return null;
    }
    return mapToAppError(error);
  }
};

export const revokeAllSessions = async (
  db: DbClient,
  userId: string,
): Promise<number> => repositories(db).sessions.revokeAllSessions(userId);

export const revokeOtherSessions = async (
  db: DbClient,
  userId: string,
  currentSessionId: string,
): Promise<number> =>
  repositories(db).sessions.revokeOtherSessions(userId, currentSessionId);

export { normalizeEmail };
