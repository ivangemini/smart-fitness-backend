import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { schema } from '../schema/index.js';

export type DatabaseSchema = typeof schema;
export type Database = NodePgDatabase<DatabaseSchema>;

export const createDatabase = (connectionString: string) => {
  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema });

  return { pool, db };
};
