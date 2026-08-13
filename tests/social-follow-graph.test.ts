import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'social-graph-access-secret-0000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'social-graph-refresh-secret-00000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runGraphTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_graph_test';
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

type UserSession = {
  user: { id: string; email: string };
  accessToken: string;
};

type Relationship = {
  schemaVersion: 1;
  following: boolean;
  followedBy: boolean;
  outgoingRequest: boolean;
  incomingRequest: boolean;
  blockedByViewer: boolean;
  blocksViewer: boolean;
};

runGraphTests('social follow graph', () => {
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
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);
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
      `truncate social_blocks, social_follow_requests, social_follows,
       social_profiles, sessions, devices, users restart identity cascade;`,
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

  const auth = (accessToken: string) => ({
    authorization: `Bearer ${accessToken}`,
  });

  const createUser = async (
    username: string,
    visibility: 'public' | 'private' = 'public',
  ): Promise<UserSession> => {
    const register = await app().inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${username}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: username,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(register.statusCode).toBe(200);
    const session = register.json() as UserSession;
    const profile = await app().inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: auth(session.accessToken),
      payload: { username, visibility },
    });
    expect(profile.statusCode).toBe(200);
    return session;
  };

  const relationshipFrom = (responseBody: unknown): Relationship =>
    (responseBody as { relationship: Relationship }).relationship;

  it('creates an immediate idempotent follow for a public profile', async () => {
    const alice = await createUser('alice_public');
    const bob = await createUser('bob_public');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await app().inject({
        method: 'POST',
        url: '/v1/social/profiles/bob_public/follow',
        headers: auth(alice.accessToken),
      });
      expect(response.statusCode).toBe(200);
      expect(relationshipFrom(response.json())).toMatchObject({
        schemaVersion: 1,
        following: true,
        outgoingRequest: false,
        blockedByViewer: false,
        blocksViewer: false,
      });
    }

    const bobView = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/alice_public',
      headers: auth(bob.accessToken),
    });
    expect(bobView.statusCode).toBe(200);
    expect(relationshipFrom(bobView.json())).toMatchObject({
      followedBy: true,
    });

    const { rows } = await pool!.query<{ count: string }>(
      'select count(*)::text as count from social_follows;',
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it('keeps Close Friends replay metadata stable and removes only the invalid edge on unfollow', async () => {
    const alice = await createUser('alice_close_owner');
    const bob = await createUser('bob_close_member');

    for (const [username, accessToken] of [
      ['alice_close_owner', bob.accessToken],
      ['bob_close_member', alice.accessToken],
    ] as const) {
      const follow = await app().inject({
        method: 'POST',
        url: `/v1/social/profiles/${username}/follow`,
        headers: auth(accessToken),
      });
      expect(follow.statusCode).toBe(200);
    }

    const aliceAddsBob = await app().inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/bob_close_member',
      headers: auth(alice.accessToken),
    });
    const bobAddsAlice = await app().inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/alice_close_owner',
      headers: auth(bob.accessToken),
    });
    expect(aliceAddsBob.statusCode).toBe(200);
    expect(bobAddsAlice.statusCode).toBe(200);

    const storedCreatedAt = new Date('2026-01-01T00:00:00.000Z');
    await pool!.query(
      `update social_story_close_friends
       set created_at = $3
       where owner_user_id = $1 and member_user_id = $2;`,
      [alice.user.id, bob.user.id, storedCreatedAt],
    );
    const replay = await app().inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/bob_close_member',
      headers: auth(alice.accessToken),
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      addedAt: storedCreatedAt.toISOString(),
    });

    const unfollow = await app().inject({
      method: 'DELETE',
      url: '/v1/social/profiles/alice_close_owner/follow',
      headers: auth(bob.accessToken),
    });
    expect(unfollow.statusCode).toBe(200);

    await expect(
      pool!.query(
        `insert into social_story_close_friends
         (owner_user_id, member_user_id)
         values ($1, $2);`,
        [alice.user.id, bob.user.id],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    const refollow = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/alice_close_owner/follow',
      headers: auth(bob.accessToken),
    });
    expect(refollow.statusCode).toBe(200);

    const { rows } = await pool!.query<{
      owner_user_id: string;
      member_user_id: string;
    }>(
      `select owner_user_id, member_user_id
       from social_story_close_friends
       order by owner_user_id, member_user_id;`,
    );
    expect(rows).toEqual([
      {
        owner_user_id: bob.user.id,
        member_user_id: alice.user.id,
      },
    ]);
  });

  it('requires approval before a private profile becomes visible', async () => {
    const alice = await createUser('alice_requester');
    const bob = await createUser('bob_private', 'private');

    const follow = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_private/follow',
      headers: auth(alice.accessToken),
    });
    expect(follow.statusCode).toBe(200);
    expect(relationshipFrom(follow.json())).toMatchObject({
      following: false,
      outgoingRequest: true,
    });

    const privateBeforeApproval = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/bob_private',
      headers: auth(alice.accessToken),
    });
    expect(privateBeforeApproval.statusCode).toBe(403);
    expect(privateBeforeApproval.json()).toMatchObject({
      error: { code: 'SOCIAL_PROFILE_PRIVATE' },
    });

    const approve = await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/alice_requester/approve',
      headers: auth(bob.accessToken),
    });
    expect(approve.statusCode).toBe(200);
    expect(relationshipFrom(approve.json())).toMatchObject({
      followedBy: true,
      incomingRequest: false,
    });

    const privateAfterApproval = await app().inject({
      method: 'GET',
      url: '/v1/social/profiles/bob_private',
      headers: auth(alice.accessToken),
    });
    expect(privateAfterApproval.statusCode).toBe(200);
    expect(relationshipFrom(privateAfterApproval.json())).toMatchObject({
      following: true,
      outgoingRequest: false,
    });
  });

  it('rejects and cancels private follow requests idempotently', async () => {
    const alice = await createUser('alice_cancel');
    const bob = await createUser('bob_reject', 'private');

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_reject/follow',
      headers: auth(alice.accessToken),
    });
    const reject = await app().inject({
      method: 'POST',
      url: '/v1/social/follow-requests/alice_cancel/reject',
      headers: auth(bob.accessToken),
    });
    expect(reject.statusCode).toBe(200);
    expect(relationshipFrom(reject.json()).incomingRequest).toBe(false);

    const cancel = await app().inject({
      method: 'DELETE',
      url: '/v1/social/profiles/bob_reject/follow',
      headers: auth(alice.accessToken),
    });
    expect(cancel.statusCode).toBe(200);
    expect(relationshipFrom(cancel.json()).outgoingRequest).toBe(false);
  });

  it('blocks symmetrically, clears relations and prevents access or follow', async () => {
    const alice = await createUser('alice_block');
    const bob = await createUser('bob_block');
    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_block/follow',
      headers: auth(alice.accessToken),
    });
    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/alice_block/follow',
      headers: auth(bob.accessToken),
    });

    const aliceAddsBob = await app().inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/bob_block',
      headers: auth(alice.accessToken),
    });
    const bobAddsAlice = await app().inject({
      method: 'PUT',
      url: '/v1/social/stories/close-friends/alice_block',
      headers: auth(bob.accessToken),
    });
    expect(aliceAddsBob.statusCode).toBe(200);
    expect(bobAddsAlice.statusCode).toBe(200);

    const blocked = await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_block/block',
      headers: auth(alice.accessToken),
    });
    expect(blocked.statusCode).toBe(200);
    expect(relationshipFrom(blocked.json())).toMatchObject({
      following: false,
      followedBy: false,
      blockedByViewer: true,
    });

    for (const request of [
      app().inject({
        method: 'GET',
        url: '/v1/social/profiles/alice_block',
        headers: auth(bob.accessToken),
      }),
      app().inject({
        method: 'POST',
        url: '/v1/social/profiles/alice_block/follow',
        headers: auth(bob.accessToken),
      }),
    ]) {
      const response = await request;
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        error: { code: 'SOCIAL_RELATION_BLOCKED' },
      });
    }

    const { rows } = await pool!.query<{
      follows: string;
      requests: string;
      close_friends: string;
    }>(
      `select
         (select count(*)::text from social_follows) as follows,
         (select count(*)::text from social_follow_requests) as requests,
         (select count(*)::text from social_story_close_friends) as close_friends;`,
    );
    expect(Number(rows[0]?.follows)).toBe(0);
    expect(Number(rows[0]?.requests)).toBe(0);
    expect(Number(rows[0]?.close_friends)).toBe(0);

    const unblocked = await app().inject({
      method: 'DELETE',
      url: '/v1/social/profiles/bob_block/block',
      headers: auth(alice.accessToken),
    });
    expect(unblocked.statusCode).toBe(200);
    expect(relationshipFrom(unblocked.json()).blockedByViewer).toBe(false);
  });

  it('rejects self relations and cascades graph rows on account deletion', async () => {
    const alice = await createUser('alice_self');
    const bob = await createUser('bob_cascade');

    for (const path of [
      '/v1/social/profiles/alice_self/follow',
      '/v1/social/profiles/alice_self/block',
    ]) {
      const response = await app().inject({
        method: 'POST',
        url: path,
        headers: auth(alice.accessToken),
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        error: { code: 'SOCIAL_SELF_RELATION' },
      });
    }

    await app().inject({
      method: 'POST',
      url: '/v1/social/profiles/bob_cascade/follow',
      headers: auth(alice.accessToken),
    });
    await pool!.query('delete from users where id = $1;', [bob.user.id]);

    const { rows } = await pool!.query<{ count: string }>(
      `select (
        (select count(*) from social_profiles) +
        (select count(*) from social_follows) +
        (select count(*) from social_follow_requests) +
        (select count(*) from social_blocks)
      )::text as count;`,
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });
});
