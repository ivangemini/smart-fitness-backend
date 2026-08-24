import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { TrainerReadScope } from '../src/services/trainer-collaboration/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_trainer_c5_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'trainer-c5-access-secret-00000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'trainer-c5-refresh-secret-0000000000000000001';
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
  APP_VERSION: 'trainer-c5-test',
};

type AuthResponse = {
  user: { id: string; email: string };
  accessToken: string;
};
type RelationshipResponse = {
  relationship: {
    id: string;
    status: 'invited' | 'active' | 'revoked';
  };
};
type Proposal = {
  id: string;
  status: 'pending' | 'withdrawn' | 'applied' | 'rejected';
  target: {
    expectedRevision: string;
    currentRevision: string | null;
    state: 'current' | 'stale' | 'unavailable';
  };
  resolvedAt: string | null;
  appliedRevision: string | null;
  appliedSyncOperationId: string | null;
};
type ProposalEnvelope = { proposal: Proposal };

runTests('human trainer collaboration C5 against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let app: ReturnType<typeof createApp>;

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
    await pool?.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    if (app) await app.close();
    await pool?.end();
    if (adminPool) {
      await adminPool.query(
        'select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid();',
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
    scopes: readonly TrainerReadScope[] = ['workout_templates'],
  ) => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/trainer/invitations',
      headers: bearer(client),
      payload: { trainerUserId: trainer.user.id, scopes },
    });
    expect(response.statusCode).toBe(200);
    const relationship = (response.json() as RelationshipResponse).relationship;
    const accept = await app.inject({
      method: 'POST',
      url: `/v1/trainer/invitations/${relationship.id}/accept`,
      headers: bearer(trainer),
    });
    expect(accept.statusCode).toBe(200);
    return relationship;
  };

  const seedTemplate = async (userId: string) => {
    const id = randomUUID();
    const createdAt = new Date('2026-08-24T10:00:00.000Z').toISOString();
    const templateData = {
      schemaVersion: 1,
      duration: '45 min',
      exercises: [
        {
          id: 'bench-press',
          name: 'Bench Press',
          isCustom: false,
          createdAt,
        },
      ],
      isCustom: true,
    };
    await pool!.query(
      `insert into workout_templates
       (id,user_id,name,goal,difficulty,duration_weeks,cadence_per_week,template_data,created_at,updated_at)
       values ($1,$2,'Strength A','strength','intermediate',8,3,$3::jsonb,$4,$4);`,
      [id, userId, JSON.stringify(templateData), createdAt],
    );
    return id;
  };

  const createProposal = (
    trainer: AuthResponse,
    relationshipId: string,
    targetId: string,
    patch: Record<string, string | number> = {
      cadencePerWeek: 4,
      goal: 'hypertrophy',
    },
  ) =>
    app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationshipId}/proposals`,
      headers: bearer(trainer),
      payload: {
        proposalType: 'workout_template_metadata_patch',
        targetId,
        patch,
        message: 'Adjust the next block.',
        idempotencyKey: randomUUID(),
      },
    });

  const decide = (
    action: 'apply' | 'reject',
    actor: AuthResponse,
    relationshipId: string,
    proposalId: string,
  ) =>
    app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationshipId}/proposals/${proposalId}/${action}`,
      headers: bearer(actor),
    });

  it('applies only by explicit client action and records one sync-visible audit outcome', async () => {
    const client = await register('apply-client');
    const trainer = await register('apply-trainer');
    const relationship = await invite(client, trainer);
    const targetId = await seedTemplate(client.user.id);
    const created = await createProposal(trainer, relationship.id, targetId);
    expect(created.statusCode).toBe(200);
    const proposal = (created.json() as ProposalEnvelope).proposal;

    expect(
      (await decide('apply', trainer, relationship.id, proposal.id)).statusCode,
    ).toBe(403);

    const appliedResponse = await decide(
      'apply',
      client,
      relationship.id,
      proposal.id,
    );
    expect(appliedResponse.statusCode).toBe(200);
    const applied = (appliedResponse.json() as ProposalEnvelope).proposal;
    expect(applied.status).toBe('applied');
    expect(applied.resolvedAt).toBeTruthy();
    expect(applied.appliedRevision).toBe('2');
    expect(applied.appliedSyncOperationId).toBeTruthy();

    const target = await pool!.query(
      `select name, goal, difficulty, duration_weeks, cadence_per_week, revision
       from workout_templates where id = $1;`,
      [targetId],
    );
    expect(target.rows[0]).toMatchObject({
      name: 'Strength A',
      goal: 'hypertrophy',
      difficulty: 'intermediate',
      duration_weeks: 8,
      cadence_per_week: 4,
      revision: '2',
    });

    const operations = await pool!.query(
      `select id, device_id, entity_type, entity_id, status, base_revision, revision, payload
       from sync_operations where user_id = $1 and entity_id = $2;`,
      [client.user.id, targetId],
    );
    expect(operations.rowCount).toBe(1);
    expect(operations.rows[0]).toMatchObject({
      id: applied.appliedSyncOperationId,
      device_id: null,
      entity_type: 'workout_templates',
      entity_id: targetId,
      status: 'applied',
      base_revision: '1',
      revision: '2',
    });
    expect(operations.rows[0]?.payload).toMatchObject({
      id: targetId,
      title: 'Strength A',
      goal: 'hypertrophy',
      cadencePerWeek: 4,
      schemaVersion: 1,
    });

    const replay = await decide('apply', client, relationship.id, proposal.id);
    expect(replay.statusCode).toBe(200);
    expect((replay.json() as ProposalEnvelope).proposal.appliedRevision).toBe(
      '2',
    );
    const afterReplay = await pool!.query(
      'select count(*)::int as count from sync_operations where user_id = $1 and entity_id = $2;',
      [client.user.id, targetId],
    );
    expect(afterReplay.rows[0]?.count).toBe(1);
  });

  it('rejects without target mutation and fails closed for stale or revoked authority', async () => {
    const client = await register('reject-client');
    const trainer = await register('reject-trainer');
    const relationship = await invite(client, trainer);
    const targetId = await seedTemplate(client.user.id);

    const rejectedProposal = (
      (
        await createProposal(trainer, relationship.id, targetId)
      ).json() as ProposalEnvelope
    ).proposal;
    const rejectedResponse = await decide(
      'reject',
      client,
      relationship.id,
      rejectedProposal.id,
    );
    expect(rejectedResponse.statusCode).toBe(200);
    expect((rejectedResponse.json() as ProposalEnvelope).proposal.status).toBe(
      'rejected',
    );
    const unchanged = await pool!.query(
      'select goal, cadence_per_week, revision from workout_templates where id = $1;',
      [targetId],
    );
    expect(unchanged.rows[0]).toMatchObject({
      goal: 'strength',
      cadence_per_week: 3,
      revision: '1',
    });
    expect(
      (await decide('apply', client, relationship.id, rejectedProposal.id))
        .statusCode,
    ).toBe(409);

    const staleProposal = (
      (
        await createProposal(trainer, relationship.id, targetId, {
          goal: 'power',
        })
      ).json() as ProposalEnvelope
    ).proposal;
    await pool!.query(
      'update workout_templates set revision = revision + 1, updated_at = now() where id = $1;',
      [targetId],
    );
    const stale = await decide(
      'apply',
      client,
      relationship.id,
      staleProposal.id,
    );
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      error: { code: 'TRAINER_PROPOSAL_STALE' },
    });

    const revokedProposal = (
      (
        await createProposal(trainer, relationship.id, targetId, {
          goal: 'endurance',
        })
      ).json() as ProposalEnvelope
    ).proposal;
    const revoke = await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/revoke`,
      headers: bearer(client),
    });
    expect(revoke.statusCode).toBe(200);
    expect(
      (await decide('apply', client, relationship.id, revokedProposal.id))
        .statusCode,
    ).toBe(403);
    expect(
      (await decide('reject', client, relationship.id, revokedProposal.id))
        .statusCode,
    ).toBe(403);
  });
});
