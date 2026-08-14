import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

process.env.AUTH_ACCESS_TOKEN_SECRET ??=
  'push-logout-test-access-secret-at-least-32-characters';
process.env.AUTH_REFRESH_TOKEN_SECRET ??=
  'push-logout-test-refresh-secret-at-least-32-characters';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS ??= '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS ??= '3600';
process.env.AUTH_ISSUER ??= 'smart-fitness-backend';
process.env.AUTH_AUDIENCE ??= 'smart-fitness-backend';

type RegisterResponse = {
  user: { id: string };
  device: { id: string };
  session: { id: string };
  accessToken: string;
};

runDbTests('push registration logout lifecycle', () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const app = createApp({
    config: {
      NODE_ENV: 'test',
      PORT: 3000,
      HOST: '127.0.0.1',
      DATABASE_URL: databaseUrl ?? '',
      LOG_LEVEL: 'silent',
      APP_VERSION: '1.0.0-test',
    },
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('invalidates the authenticated device registration when the session logs out', async () => {
    const email = `push-logout-${randomUUID()}@example.com`;
    const registerResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Push Logout Test',
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0-test',
      },
    });

    expect(registerResponse.statusCode).toBe(200);
    const auth = registerResponse.json() as RegisterResponse;

    const pushResponse = await app.inject({
      method: 'POST',
      url: '/v1/push/registrations',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: {
        deviceId: auth.device.id,
        platform: 'ios',
        provider: 'apns',
        token: `logout-test-${randomUUID()}`,
      },
    });
    expect(pushResponse.statusCode).toBe(200);

    const beforeLogout = await pool.query<{ invalidated_at: Date | null }>(
      `select invalidated_at
       from push_device_registrations
       where user_id = $1 and device_id = $2;`,
      [auth.user.id, auth.device.id],
    );
    expect(beforeLogout.rows[0]?.invalidated_at).toBeNull();

    const logoutResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: { authorization: `Bearer ${auth.accessToken}` },
    });
    expect(logoutResponse.statusCode).toBe(200);
    expect(logoutResponse.json()).toEqual({ success: true });

    const afterLogout = await pool.query<{
      invalidated_at: Date | null;
      revoked_at: Date | null;
    }>(
      `select
         (select invalidated_at
          from push_device_registrations
          where user_id = $1 and device_id = $2) as invalidated_at,
         (select revoked_at from sessions where id = $3) as revoked_at;`,
      [auth.user.id, auth.device.id, auth.session.id],
    );
    expect(afterLogout.rows[0]?.invalidated_at).not.toBeNull();
    expect(afterLogout.rows[0]?.revoked_at).not.toBeNull();

    await pool.query('delete from users where id = $1;', [auth.user.id]);
  });
});
