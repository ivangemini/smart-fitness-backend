import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import { projectDataAccessExportTrainerCollaboration } from '../src/privacy/data-access-export-trainer-collaboration-projection.js';
import { DataAccessExportTrainerCollaborationRepository } from '../src/repositories/data-access-export-trainer-collaboration-repository.js';
import {
  createTrainerCollaborationService,
  type TrainerReadScope,
} from '../src/services/trainer-collaboration/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_trainer_collab_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'trainer-collaboration-access-secret-000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'trainer-collaboration-refresh-secret-00000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: 'trainer-collaboration-test',
};

type AuthResponse = {
  user: { id: string; email: string };
  accessToken: string;
};

type RelationshipResponse = {
  relationship: {
    id: string;
    status: 'invited' | 'active' | 'revoked';
    scopes: readonly string[];
  };
};

const statusSecret = (): string =>
  Buffer.from(`${randomUUID()}${randomUUID()}`, 'utf8').toString('base64url');

runTests('human trainer collaboration C1 against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let app: ReturnType<typeof createApp>;

  const db = (): Database => (app as unknown as { db: Database }).db;
  const bearer = (auth: AuthResponse) => ({
    authorization: `Bearer ${auth.accessToken}`,
  });

  beforeAll(async () => {
    if (!adminPool || !pool || !databaseUrl) return;
    await adminPool.query(`create database "${databaseName}";`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    app = createApp({ config: testConfig });
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      'truncate trainer_relationship_events, trainer_relationships, account_deletion_receipts, sessions, devices, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    if (app) await app.close();
    await pool?.end();
    if (adminPool) {
      await adminPool.query(
        `select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid();`,
        [databaseName],
      );
      await adminPool.query(`drop database if exists "${databaseName}";`);
      await adminPool.end();
    }
  });

  const register = async (label: string): Promise<AuthResponse> => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${label}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: label,
        deviceName: 'iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as AuthResponse;
  };

  const invite = async (
    client: AuthResponse,
    trainer: AuthResponse,
    scopes: readonly TrainerReadScope[] = [
      'workout_history_summary',
      'progress_summary',
    ],
  ) => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/trainer/invitations',
      headers: bearer(client),
      payload: { trainerUserId: trainer.user.id, scopes },
    });
    expect(response.statusCode).toBe(200);
    return (response.json() as RelationshipResponse).relationship;
  };

  const accept = async (trainer: AuthResponse, relationshipId: string) =>
    app.inject({
      method: 'POST',
      url: `/v1/trainer/invitations/${relationshipId}/accept`,
      headers: bearer(trainer),
    });

  it('keeps C1 capabilities relationship-only and requires authentication', async () => {
    const unauthorized = await app.inject({
      method: 'GET',
      url: '/v1/trainer/capabilities',
    });
    expect(unauthorized.statusCode).toBe(401);

    const client = await register('capabilities-client');
    const response = await app.inject({
      method: 'GET',
      url: '/v1/trainer/capabilities',
      headers: bearer(client),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      capabilities: {
        schemaVersion: 1,
        relationshipLifecycle: ['invited', 'active', 'revoked'],
        privateFitnessReadsEnabled: false,
        directFitnessMutationEnabled: false,
      },
    });
  });

  it('enforces exact invitation identity, allowlisted scopes and one open pair', async () => {
    const client = await register('client');
    const trainer = await register('trainer');

    const self = await app.inject({
      method: 'POST',
      url: '/v1/trainer/invitations',
      headers: bearer(client),
      payload: {
        trainerUserId: client.user.id,
        scopes: ['progress_summary'],
      },
    });
    expect(self.statusCode).toBe(400);

    const duplicateScopes = await app.inject({
      method: 'POST',
      url: '/v1/trainer/invitations',
      headers: bearer(client),
      payload: {
        trainerUserId: trainer.user.id,
        scopes: ['progress_summary', 'progress_summary'],
      },
    });
    expect(duplicateScopes.statusCode).toBe(400);

    const missingTrainer = await app.inject({
      method: 'POST',
      url: '/v1/trainer/invitations',
      headers: bearer(client),
      payload: {
        trainerUserId: randomUUID(),
        scopes: ['progress_summary'],
      },
    });
    expect(missingTrainer.statusCode).toBe(404);

    const relationship = await invite(client, trainer);
    expect(relationship).toMatchObject({
      status: 'invited',
      scopes: ['workout_history_summary', 'progress_summary'],
    });

    const duplicatePair = await app.inject({
      method: 'POST',
      url: '/v1/trainer/invitations',
      headers: bearer(client),
      payload: {
        trainerUserId: trainer.user.id,
        scopes: ['training_programs'],
      },
    });
    expect(duplicatePair.statusCode).toBe(409);
  });

  it('allows only the invited trainer to accept and isolates unrelated accounts', async () => {
    const client = await register('accept-client');
    const trainer = await register('accept-trainer');
    const stranger = await register('accept-stranger');
    const relationship = await invite(client, trainer);

    const clientAttempt = await accept(client, relationship.id);
    expect(clientAttempt.statusCode).toBe(404);
    const strangerAttempt = await accept(stranger, relationship.id);
    expect(strangerAttempt.statusCode).toBe(404);

    const accepted = await accept(trainer, relationship.id);
    expect(accepted.statusCode).toBe(200);
    expect((accepted.json() as RelationshipResponse).relationship.status).toBe(
      'active',
    );

    const strangerList = await app.inject({
      method: 'GET',
      url: '/v1/trainer/relationships',
      headers: bearer(stranger),
    });
    expect(strangerList.statusCode).toBe(200);
    expect(strangerList.json()).toEqual({ relationships: [] });
  });

  it('authorizes only an exact active granted scope and revokes it immediately', async () => {
    const client = await register('scope-client');
    const trainer = await register('scope-trainer');
    const stranger = await register('scope-stranger');
    const relationship = await invite(client, trainer, ['progress_summary']);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);

    const service = createTrainerCollaborationService(db());
    await expect(
      service.assertTrainerReadScope({
        relationshipId: relationship.id,
        trainerUserId: trainer.user.id,
        clientUserId: client.user.id,
        scope: 'progress_summary',
      }),
    ).resolves.toBeUndefined();
    await expect(
      service.assertTrainerReadScope({
        relationshipId: relationship.id,
        trainerUserId: trainer.user.id,
        clientUserId: client.user.id,
        scope: 'recovery_summary',
      }),
    ).rejects.toMatchObject({ code: 'TRAINER_SCOPE_NOT_AUTHORIZED' });
    await expect(
      service.assertTrainerReadScope({
        relationshipId: relationship.id,
        trainerUserId: stranger.user.id,
        clientUserId: client.user.id,
        scope: 'progress_summary',
      }),
    ).rejects.toMatchObject({ code: 'TRAINER_SCOPE_NOT_AUTHORIZED' });

    const strangerRevoke = await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/revoke`,
      headers: bearer(stranger),
    });
    expect(strangerRevoke.statusCode).toBe(404);

    const revoke = await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/revoke`,
      headers: bearer(client),
    });
    expect(revoke.statusCode).toBe(200);
    expect((revoke.json() as RelationshipResponse).relationship.status).toBe(
      'revoked',
    );

    await expect(
      service.assertTrainerReadScope({
        relationshipId: relationship.id,
        trainerUserId: trainer.user.id,
        clientUserId: client.user.id,
        scope: 'progress_summary',
      }),
    ).rejects.toMatchObject({ code: 'TRAINER_SCOPE_NOT_AUTHORIZED' });

    const replacement = await invite(client, trainer, ['training_programs']);
    expect(replacement.id).not.toBe(relationship.id);
  });

  it('exports only subject relationship metadata without raw account or relationship ids', async () => {
    const client = await register('export-client');
    const trainer = await register('export-trainer');
    const relationship = await invite(client, trainer, [
      'workout_templates',
      'training_programs',
    ]);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);

    const source = new DataAccessExportTrainerCollaborationRepository(db());
    const records = await source.loadForUser(client.user.id);
    expect(records).not.toBeNull();
    const projection = projectDataAccessExportTrainerCollaboration(
      records!,
      client.user.id,
    );

    expect(projection).toMatchObject({
      schemaVersion: 1,
      surfaceId: 'trainer_collaboration_relationships_and_scope_history',
      relationships: [
        {
          relationshipReference: 'relationship-1',
          subjectRole: 'client',
          status: 'active',
          scopes: ['workout_templates', 'training_programs'],
          lifecycle: [
            { eventType: 'invitation_created' },
            { eventType: 'invitation_accepted' },
          ],
        },
      ],
    });
    const serialized = JSON.stringify(projection);
    expect(serialized).not.toContain(relationship.id);
    expect(serialized).not.toContain(client.user.id);
    expect(serialized).not.toContain(trainer.user.id);
    expect(serialized).not.toContain(client.user.email);
    expect(serialized).not.toContain(trainer.user.email);
  });

  it('cascades relationship authority and events when either participant deletes their account', async () => {
    const client = await register('delete-client');
    const trainer = await register('delete-trainer');
    const relationship = await invite(client, trainer, ['recovery_summary']);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);

    const before = await pool!.query<{ relationships: string; events: string }>(
      `select
         (select count(*)::text from trainer_relationships where id = $1) as relationships,
         (select count(*)::text from trainer_relationship_events where relationship_id = $1) as events;`,
      [relationship.id],
    );
    expect(before.rows[0]).toEqual({ relationships: '1', events: '2' });

    const deletion = await app.inject({
      method: 'DELETE',
      url: '/v1/auth/account',
      headers: bearer(client),
      payload: {
        password: 'StrongPass123!',
        requestId: randomUUID(),
        statusSecret: statusSecret(),
      },
    });
    expect(deletion.statusCode).toBe(200);

    const after = await pool!.query<{ relationships: string; events: string }>(
      `select
         (select count(*)::text from trainer_relationships where id = $1) as relationships,
         (select count(*)::text from trainer_relationship_events where relationship_id = $1) as events;`,
      [relationship.id],
    );
    expect(after.rows[0]).toEqual({ relationships: '0', events: '0' });

    const trainerStillExists = await pool!.query<{ count: string }>(
      'select count(*)::text as count from users where id = $1;',
      [trainer.user.id],
    );
    expect(trainerStillExists.rows[0]?.count).toBe('1');
  });
});
