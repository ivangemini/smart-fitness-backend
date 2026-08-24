import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { TrainerReadScope } from '../src/services/trainer-collaboration/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_trainer_c4_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'trainer-c4-access-secret-00000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'trainer-c4-refresh-secret-0000000000000000001';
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
  APP_VERSION: 'trainer-c4-test',
};

type AuthResponse = {
  user: { id: string; email: string };
  accessToken: string;
};
type RelationshipResponse = {
  relationship: { id: string; status: 'invited' | 'active' | 'revoked' };
};
type Proposal = {
  schemaVersion: 1;
  id: string;
  relationshipId: string;
  status: 'pending' | 'withdrawn';
  proposalType: 'workout_template_metadata_patch';
  target: {
    type: 'workout_template';
    id: string;
    expectedRevision: string;
    currentRevision: string | null;
    state: 'current' | 'stale' | 'unavailable';
  };
  before: {
    name: string;
    goal: string;
    difficulty: string;
    durationWeeks: number;
    cadencePerWeek: number;
  };
  patch: Record<string, string | number>;
  changes: Array<{
    field: string;
    before: string | number;
    after: string | number;
  }>;
  message: string | null;
  withdrawnAt: string | null;
};
type ProposalEnvelope = { proposal: Proposal };
type ProposalListEnvelope = { proposals: Proposal[] };

runTests('human trainer collaboration C4 against PostgreSQL', () => {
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
    scopes: readonly TrainerReadScope[],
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

  const accept = (trainer: AuthResponse, relationshipId: string) =>
    app.inject({
      method: 'POST',
      url: `/v1/trainer/invitations/${relationshipId}/accept`,
      headers: bearer(trainer),
    });

  const seedTemplate = async (userId: string) => {
    const id = randomUUID();
    await pool!.query(
      `insert into workout_templates
       (id,user_id,name,goal,difficulty,duration_weeks,cadence_per_week)
       values ($1,$2,'Strength A','strength','intermediate',8,3);`,
      [id, userId],
    );
    return id;
  };

  const createProposal = (
    actor: AuthResponse,
    relationshipId: string,
    targetId: string,
    idempotencyKey = randomUUID(),
  ) =>
    app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationshipId}/proposals`,
      headers: bearer(actor),
      payload: {
        proposalType: 'workout_template_metadata_patch',
        targetId,
        patch: { cadencePerWeek: 4, goal: 'hypertrophy' },
        message: 'Shift the next block toward hypertrophy.',
        idempotencyKey,
      },
    });

  it('keeps proposals scoped, idempotent, preview-only and stale-aware', async () => {
    const client = await register('proposal-client');
    const trainer = await register('proposal-trainer');
    const stranger = await register('proposal-stranger');
    const otherClient = await register('proposal-other-client');
    const relationship = await invite(client, trainer, ['workout_templates']);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);
    const templateId = await seedTemplate(client.user.id);
    const foreignTemplateId = await seedTemplate(otherClient.user.id);

    expect(
      (await createProposal(client, relationship.id, templateId)).statusCode,
    ).toBe(403);
    expect(
      (await createProposal(trainer, relationship.id, foreignTemplateId))
        .statusCode,
    ).toBe(404);

    const idempotencyKey = randomUUID();
    const first = await createProposal(
      trainer,
      relationship.id,
      templateId,
      idempotencyKey,
    );
    expect(first.statusCode).toBe(200);
    const proposal = (first.json() as ProposalEnvelope).proposal;
    expect(proposal.target).toEqual({
      type: 'workout_template',
      id: templateId,
      expectedRevision: '1',
      currentRevision: '1',
      state: 'current',
    });
    expect(proposal.before).toEqual({
      name: 'Strength A',
      goal: 'strength',
      difficulty: 'intermediate',
      durationWeeks: 8,
      cadencePerWeek: 3,
    });
    expect(proposal.patch).toEqual({ cadencePerWeek: 4, goal: 'hypertrophy' });
    expect(proposal.changes).toEqual([
      { field: 'goal', before: 'strength', after: 'hypertrophy' },
      { field: 'cadencePerWeek', before: 3, after: 4 },
    ]);

    const replay = await createProposal(
      trainer,
      relationship.id,
      templateId,
      idempotencyKey,
    );
    expect((replay.json() as ProposalEnvelope).proposal.id).toBe(proposal.id);
    const rows = await pool!.query(
      'select count(*)::int as count from trainer_proposals where relationship_id = $1;',
      [relationship.id],
    );
    expect(rows.rows[0]?.count).toBe(1);
    const unchanged = await pool!.query(
      'select goal, cadence_per_week from workout_templates where id = $1;',
      [templateId],
    );
    expect(unchanged.rows[0]).toMatchObject({
      goal: 'strength',
      cadence_per_week: 3,
    });

    const clientList = await app.inject({
      method: 'GET',
      url: `/v1/trainer/relationships/${relationship.id}/proposals`,
      headers: bearer(client),
    });
    expect(clientList.statusCode).toBe(200);
    expect((clientList.json() as ProposalListEnvelope).proposals[0]?.id).toBe(
      proposal.id,
    );
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/trainer/relationships/${relationship.id}/proposals`,
          headers: bearer(stranger),
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/trainer/relationships/${relationship.id}/proposals/${proposal.id}/apply`,
          headers: bearer(trainer),
        })
      ).statusCode,
    ).toBe(403);

    await pool!.query(
      `update workout_templates
       set goal = 'power', revision = revision + 1, updated_at = now()
       where id = $1;`,
      [templateId],
    );
    const staleList = await app.inject({
      method: 'GET',
      url: `/v1/trainer/relationships/${relationship.id}/proposals`,
      headers: bearer(client),
    });
    expect(
      (staleList.json() as ProposalListEnvelope).proposals[0]?.target,
    ).toMatchObject({
      expectedRevision: '1',
      currentRevision: '2',
      state: 'stale',
    });

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/trainer/relationships/${relationship.id}/proposals/${proposal.id}/withdraw`,
          headers: bearer(client),
        })
      ).statusCode,
    ).toBe(403);
    const withdrawn = await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/proposals/${proposal.id}/withdraw`,
      headers: bearer(trainer),
    });
    expect((withdrawn.json() as ProposalEnvelope).proposal.status).toBe(
      'withdrawn',
    );
    expect(
      (withdrawn.json() as ProposalEnvelope).proposal.withdrawnAt,
    ).toBeTruthy();
  });

  it('requires an active workout-template scope and fails closed after revoke', async () => {
    const client = await register('scope-client');
    const trainer = await register('scope-trainer');
    const relationship = await invite(client, trainer, ['progress_summary']);
    const templateId = await seedTemplate(client.user.id);
    expect(
      (await createProposal(trainer, relationship.id, templateId)).statusCode,
    ).toBe(403);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);
    expect(
      (await createProposal(trainer, relationship.id, templateId)).statusCode,
    ).toBe(403);

    const revoke = await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/revoke`,
      headers: bearer(client),
    });
    expect(revoke.statusCode).toBe(200);
    const list = await app.inject({
      method: 'GET',
      url: `/v1/trainer/relationships/${relationship.id}/proposals`,
      headers: bearer(client),
    });
    expect(list.statusCode).toBe(403);
  });
});
