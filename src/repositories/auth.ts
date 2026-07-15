import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { users } from '../schema/users.js';
import { devices } from '../schema/devices.js';
import { sessions } from '../schema/sessions.js';
import { AppError } from '../lib/errors.js';

export type DbClient = Pick<Database, 'select' | 'insert' | 'update'>;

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

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const findUserByEmail = async (db: DbClient, email: string) => {
  const normalizedEmail = normalizeEmail(email);
  const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
  return rows[0] ?? null;
};

export const findUserById = async (db: DbClient, userId: string) => {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ?? null;
};

export const createUser = async (db: DbClient, input: CreateUserInput) => {
  const email = normalizeEmail(input.email);

  try {
    const [row] = await db
      .insert(users)
      .values({
        email,
        passwordHash: input.passwordHash,
        displayName: input.displayName ?? null,
        avatarUrl: input.avatarUrl ?? null,
      })
      .returning();

    if (!row) {
      throw new AppError(500, 'DATABASE_ERROR', 'Failed to create user');
    }

    return row;
  } catch (error) {
    const details = error as { code?: string; cause?: { code?: string }; message?: string };
    const duplicateEmail =
      details.code === '23505' ||
      details.cause?.code === '23505' ||
      (details.message?.includes('duplicate key value violates unique constraint') &&
        details.message.includes('users_email_unique'));

    if (duplicateEmail) {
      throw new AppError(409, 'AUTH_EMAIL_ALREADY_EXISTS', 'Email is already registered');
    }

    throw error;
  }
};

export const createDevice = async (db: DbClient, input: CreateDeviceInput) => {
  const [row] = await db
    .insert(devices)
    .values({
      userId: input.userId,
      deviceName: input.deviceName,
      platform: input.platform,
      appVersion: input.appVersion,
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [devices.userId, devices.deviceName, devices.platform],
      set: {
        appVersion: input.appVersion,
        lastSeenAt: new Date(),
      },
    })
    .returning();

  if (!row) {
    throw new AppError(500, 'DATABASE_ERROR', 'Failed to create device');
  }

  return row;
};

export const touchDevice = async (db: DbClient, deviceId: string, appVersion?: string) => {
  const [row] = await db
    .update(devices)
    .set({
      lastSeenAt: new Date(),
      ...(appVersion ? { appVersion } : {}),
    })
    .where(eq(devices.id, deviceId))
    .returning();

  return row ?? null;
};

export const createSession = async (db: DbClient, input: CreateSessionInput) => {
  const [row] = await db
    .insert(sessions)
    .values({
      id: input.id,
      userId: input.userId,
      deviceId: input.deviceId,
      refreshTokenHash: input.refreshTokenHash,
      expiresAt: input.expiresAt,
    })
    .returning();

  if (!row) {
    throw new AppError(500, 'DATABASE_ERROR', 'Failed to create session');
  }

  return row;
};

export const findSessionById = async (db: DbClient, sessionId: string) => {
  const rows = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  return rows[0] ?? null;
};

export const findActiveSessionByRefreshHash = async (db: DbClient, refreshTokenHash: string) => {
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.refreshTokenHash, refreshTokenHash))
    .limit(1);
  return rows[0] ?? null;
};

export const revokeSession = async (db: DbClient, sessionId: string) => {
  const [row] = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.id, sessionId))
    .returning();

  return row ?? null;
};

export const revokeAllSessions = async (db: DbClient, userId: string) => {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.userId, userId))
    .returning({ id: sessions.id });

  return rows.length;
};
