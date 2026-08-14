import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

process.env.AUTH_ACCESS_TOKEN_SECRET ??=
  'push-session-revoke-test-access-secret-at-least-32-characters';
process.env.AUTH_REFRESH_TOKEN_SECRET ??=
  'push-session-revoke-test-refresh-secret-at-least-32-characters';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS ??= '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS ??= '3600';
process.env.AUTH_ISSUER ??= 'smart-fitness-backend';
process.env.AUTH_AUDIENCE ??= 'smart-fitness-backend';

type AuthResponse = {
  user: { id: string };
  device: { id: string };
  session: { id: string };
  accessToken: string;
};

runDbTests('push registration remote session revocation lifecycle', () => {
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

  const login = async (
    email: string,
    deviceName: string,
  ): Promise<AuthResponse> => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {
        email,
        password: 'StrongPass123!',
        deviceName,
        platform: 'ios',
        appVersion: '1.0.0-test',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthResponse;
  };

  const registerPush = async (auth: AuthResponse): Promise<void> => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/push/registrations',
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: {
        deviceId: auth.device.id,
        platform: 'ios',
        provider: 'apns',
        token: `remote-revoke-${randomUUID()}`,
      },
    });
    expect(response.statusCode).toBe(200);
  };

  it('invalidates only devices whose remote sessions are revoked', async () => {
    const email = `push-session-revoke-${randomUUID()}@example.com`;
    const registerResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Push Session Revoke Test',
        deviceName: 'Current iPhone',
        platform: 'ios',
        appVersion: '1.0.0-test',
      },
    });
    expect(registerResponse.statusCode).toBe(200);
    const current = registerResponse.json() as AuthResponse;
    const remoteOne = await login(email, 'Remote iPhone One');
    const remoteTwo = await login(email, 'Remote iPhone Two');

    await registerPush(current);
    await registerPush(remoteOne);
    await registerPush(remoteTwo);

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/v1/auth/sessions/${remoteOne.session.id}`,
      headers: { authorization: `Bearer ${current.accessToken}` },
    });
    expect(deleteResponse.statusCode).toBe(200);
    expect(deleteResponse.json()).toEqual({ success: true });

    const afterDelete = await pool.query<{
      invalidated_at: Date | null;
      revoked_at: Date | null;
    }>(
      `select
         (select invalidated_at
          from push_device_registrations
          where user_id = $1 and device_id = $2) as invalidated_at,
         (select revoked_at from sessions where id = $3) as revoked_at;`,
      [current.user.id, remoteOne.device.id, remoteOne.session.id],
    );
    expect(afterDelete.rows[0]?.invalidated_at).not.toBeNull();
    expect(afterDelete.rows[0]?.revoked_at).not.toBeNull();

    const revokeOthersResponse = await app.inject({
      method: 'POST',
      url: '/v1/auth/sessions/revoke-others',
      headers: { authorization: `Bearer ${current.accessToken}` },
    });
    expect(revokeOthersResponse.statusCode).toBe(200);
    expect(revokeOthersResponse.json()).toEqual({
      success: true,
      revokedCount: 1,
    });

    const pushState = await pool.query<{
      device_id: string;
      invalidated_at: Date | null;
    }>(
      `select device_id, invalidated_at
       from push_device_registrations
       where user_id = $1
         and device_id = any($2::text[])
       order by device_id;`,
      [
        current.user.id,
        [current.device.id, remoteOne.device.id, remoteTwo.device.id],
      ],
    );
    const sessionState = await pool.query<{
      id: string;
      revoked_at: Date | null;
    }>(
      `select id, revoked_at
       from sessions
       where id = any($1::uuid[])
       order by id;`,
      [[current.session.id, remoteOne.session.id, remoteTwo.session.id]],
    );

    const pushByDevice = new Map(
      pushState.rows.map((row) => [row.device_id, row]),
    );
    const sessionById = new Map(sessionState.rows.map((row) => [row.id, row]));
    expect(pushByDevice.get(current.device.id)?.invalidated_at).toBeNull();
    expect(sessionById.get(current.session.id)?.revoked_at).toBeNull();
    expect(
      pushByDevice.get(remoteOne.device.id)?.invalidated_at,
    ).not.toBeNull();
    expect(sessionById.get(remoteOne.session.id)?.revoked_at).not.toBeNull();
    expect(
      pushByDevice.get(remoteTwo.device.id)?.invalidated_at,
    ).not.toBeNull();
    expect(sessionById.get(remoteTwo.session.id)?.revoked_at).not.toBeNull();

    await pool.query('delete from users where id = $1;', [current.user.id]);
  });
});
