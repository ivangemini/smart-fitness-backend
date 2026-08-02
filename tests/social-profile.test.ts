import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-test-access-secret-000000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-test-refresh-secret-00000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runSocialTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_profile_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: testDatabaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

type AuthBody = {
  user: { id: string; email: string };
  accessToken: string;
};

type SocialProfile = {
  schemaVersion: 1;
  username: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  visibility: 'public' | 'private';
  createdAt: string;
  updatedAt: string;
};

runSocialTests('social profile foundation', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
    : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${databaseName};`);
    }
    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testDatabaseUrl.toString() },
      stdio: 'inherit',
    });
    apps.push(createApp({ config: testConfig }));
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      'truncate social_profiles, sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    while (apps.length) await apps.pop()?.close();
    await pool?.end();
    await adminPool?.end();
  });

  const app = () => {
    const instance = apps[0];
    if (!instance) throw new Error('Test app was not initialized');
    return instance;
  };

  const register = async (displayName = 'Alice') => {
    const password = 'StrongPass123!';
    const response = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `social-${randomUUID()}@example.com`,
        password,
        displayName,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return { body: response.json() as AuthBody, password };
  };

  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  it('returns null until the authenticated user creates a social profile', async () => {
    const { body } = await register();
    const response = await app().inject({
      method: 'GET',
      url: '/v1/social/profile',
      headers: auth(body.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ profile: null });
  });

  it('creates a bounded profile, normalizes username and never exposes account identity', async () => {
    const { body } = await register('Alice Private');
    const response = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(body.accessToken),
      payload: {
        username: 'Alice_Fit',
        bio: 'Training consistently.',
        visibility: 'private',
      },
    });
    const profile = (response.json() as { profile: SocialProfile }).profile;

    expect(response.statusCode).toBe(200);
    expect(profile).toMatchObject({
      schemaVersion: 1,
      username: 'alice_fit',
      displayName: 'Alice Private',
      bio: 'Training consistently.',
      visibility: 'private',
    });
    expect(profile.createdAt).toBeTruthy();
    const serialized = JSON.stringify(response.json());
    expect(serialized).not.toContain(body.user.email);
    expect(serialized).not.toContain(body.user.id);
    expect(serialized).not.toContain('accessToken');
  });

  it('looks up a public profile by case-insensitive canonical username', async () => {
    const { body } = await register();
    await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(body.accessToken),
      payload: { username: 'Runner_One', visibility: 'public' },
    });

    const response = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/RUNNER_ONE',
      headers: auth(body.accessToken),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      profile: { username: 'runner_one', schemaVersion: 1 },
    });
  });

  it('allows the owner to read a private profile and denies another user', async () => {
    const owner = await register('Private Owner');
    const viewer = await register('Other Viewer');
    await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(owner.body.accessToken),
      payload: {
        username: 'private_owner',
        bio: 'Owner-only until follow contracts exist.',
        visibility: 'private',
      },
    });

    const ownLookup = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/PRIVATE_OWNER',
      headers: auth(owner.body.accessToken),
    });
    expect(ownLookup.statusCode).toBe(200);

    const otherLookup = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/private_owner',
      headers: auth(viewer.body.accessToken),
    });
    expect(otherLookup.statusCode).toBe(403);
    expect(otherLookup.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_PRIVATE' },
    });
    expect(JSON.stringify(otherLookup.json())).not.toContain(
      'Owner-only until follow contracts exist.',
    );
  });

  it('updates the existing profile instead of creating a second row', async () => {
    const { body } = await register();
    for (const payload of [
      { username: 'first_name' },
      {
        username: 'second_name',
        displayName: 'Second Name',
        bio: null,
        visibility: 'private' as const,
      },
    ]) {
      const response = await app().inject({
        method: 'PUT',
        url: '/v1/social/profile',
        headers: auth(body.accessToken),
        payload,
      });
      expect(response.statusCode).toBe(200);
    }

    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_profiles;',
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it('rejects duplicate and reserved usernames with stable errors', async () => {
    const first = await register('First');
    const second = await register('Second');
    await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(first.body.accessToken),
      payload: { username: 'unique_lifter' },
    });

    const duplicate = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(second.body.accessToken),
      payload: { username: 'UNIQUE_LIFTER' },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({
      error: { code: 'SOCIAL_USERNAME_TAKEN' },
    });

    const reserved = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(second.body.accessToken),
      payload: { username: 'support' },
    });
    expect(reserved.statusCode).toBe(400);
    expect(reserved.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('requires authentication and rejects unknown profile fields', async () => {
    const unauthenticated = await app().inject({
      method: 'GET',
      url: '/v1/social/profile',
    });
    expect(unauthenticated.statusCode).toBe(401);

    const { body } = await register();
    const unknownField = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(body.accessToken),
      payload: { username: 'safe_name', email: 'leak@example.com' },
    });
    expect(unknownField.statusCode).toBe(400);
  });

  it('deletes the social profile through the existing account cascade', async () => {
    const { body, password } = await register();
    await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(body.accessToken),
      payload: { username: 'delete_me' },
    });

    const deletion = await app().inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      headers: auth(body.accessToken),
      payload: { password },
    });
    expect(deletion.statusCode).toBe(200);

    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_profiles;',
    );
    expect(Number(rows[0]?.count)).toBe(0);
  });
});
