import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from 'pg';

import { createApp } from '../app/createApp.js';
import { loadEnv } from '../config/env.js';

const waitForDatabase = async (
  connectionString: string,
  timeoutMs = 60_000,
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const client = new Client({ connectionString });
    try {
      await client.connect();
      await client.query('select 1');
      await client.end();
      return;
    } catch {
      await client.end().catch(() => undefined);
      await sleep(2_000);
    }
  }

  throw new Error('Database was not ready before timeout');
};

const runMigrations = (): void => {
  execFileSync('npm', ['run', 'db:migrate'], {
    stdio: 'inherit',
    env: process.env,
  });
};

const main = async (): Promise<void> => {
  const env = loadEnv();

  console.info('Waiting for PostgreSQL readiness');
  await waitForDatabase(env.DATABASE_URL);

  console.info('Running migrations');
  runMigrations();

  const app = createApp({ config: env });
  try {
    const address = await app.listen({ host: env.HOST, port: env.PORT });
    app.log.info({ address }, 'server listening');
  } catch (error) {
    app.log.error(error, 'server startup failed');
    process.exitCode = 1;
    await app.close();
  }
};

void main().catch((error: unknown) => {
  console.error('production startup failed', error);
  process.exitCode = 1;
});
