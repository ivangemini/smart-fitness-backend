import { randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { bigint, index, timestamp, uuid } from 'drizzle-orm/pg-core';

export const createUuid = (): string => randomUUID();

export const createSyncColumns = () => ({
  id: uuid('id').primaryKey().$defaultFn(createUuid),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
  revision: bigint('revision', { mode: 'bigint' })
    .notNull()
    .default(sql`1`),
  deviceId: uuid('device_id'),
  updatedBy: uuid('updated_by'),
});

export const createSyncIndexes = <
  T extends {
    updatedAt: AnyPgColumn;
    revision: AnyPgColumn;
    deviceId: AnyPgColumn;
  },
>(
  tableName: string,
  columns: T,
) =>
  [
    index(`${tableName}_updated_at_idx`).on(columns.updatedAt),
    index(`${tableName}_revision_idx`).on(columns.revision),
    index(`${tableName}_device_id_idx`).on(columns.deviceId),
  ] as const;

export const createUserIndex = <T extends { userId: AnyPgColumn }>(
  tableName: string,
  columns: T,
) => index(`${tableName}_user_id_idx`).on(columns.userId);
