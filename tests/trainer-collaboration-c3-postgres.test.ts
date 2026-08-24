import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { TrainerReadScope } from '../src/services/trainer-collaboration/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_trainer_c3_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET = 'trainer-c3-access-secret-00000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET = 'trainer-c3-refresh-secret-0000000000000000001';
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
  APP_VERSION: 'trainer-c3-test',
};

type AuthResponse = {
  user: { id: string; email: string };
  accessToken: string;
};

type RelationshipResponse = {
  relationship: { id: string; status: 'invited' | 'active' | 'revoked' };
};

runTests('human trainer collaboration C3 against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl.toString() })
    : null;
  let app: ReturnType<typeof createApp>;
  const bearer = (auth: AuthResponse) => ({ authorization: `Bearer ${auth.accessToken}` });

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

  const getEvidence = (
    actor: AuthResponse,
    relationshipId: string,
    scope: TrainerReadScope,
  ) =>
    app.inject({
      method: 'GET',
      url: `/v1/trainer/relationships/${relationshipId}/evidence/${scope}`,
      headers: bearer(actor),
    });

  it('blocks pending, unrelated, client-side and ungranted evidence reads', async () => {
    const client = await register('scope-client');
    const trainer = await register('scope-trainer');
    const stranger = await register('scope-stranger');
    const relationship = await invite(client, trainer, ['progress_summary']);

    expect((await getEvidence(trainer, relationship.id, 'progress_summary')).statusCode).toBe(403);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);
    expect((await getEvidence(stranger, relationship.id, 'progress_summary')).statusCode).toBe(404);
    expect((await getEvidence(client, relationship.id, 'progress_summary')).statusCode).toBe(403);
    expect((await getEvidence(trainer, relationship.id, 'recovery_summary')).statusCode).toBe(403);
    expect((await getEvidence(trainer, relationship.id, 'progress_summary')).statusCode).toBe(200);
  });

  it('returns all five granted scopes through minimized DTOs without private sync fields', async () => {
    const client = await register('evidence-client');
    const trainer = await register('evidence-trainer');
    const scopes: TrainerReadScope[] = [
      'workout_history_summary',
      'workout_templates',
      'training_programs',
      'progress_summary',
      'recovery_summary',
    ];
    const relationship = await invite(client, trainer, scopes);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);

    const templateId = randomUUID();
    const programId = randomUUID();
    const sessionId = randomUUID();
    const sessionExerciseId = randomUUID();
    await pool!.query(
      `insert into workout_templates
        (id,user_id,name,description,goal,difficulty,duration_weeks,cadence_per_week,template_data)
       values ($1,$2,'Strength A','PRIVATE_TEMPLATE_NOTE','strength','intermediate',8,3,$3::jsonb);
       insert into training_programs
        (id,user_id,name,description,goal,difficulty,duration_weeks,is_active,program_data)
       values ($4,$2,'Program A','PRIVATE_PROGRAM_NOTE','strength','intermediate',8,true,$5::jsonb);
       insert into weight_history (id,user_id,measured_at,value,unit,source,notes)
       values ($6,$2,now(),75.5,'kg','manual','PRIVATE_WEIGHT_NOTE');
       insert into body_measurements
        (id,user_id,measured_at,measurement_type,body_part,value,unit,notes)
       values ($7,$2,now(),'circumference','waist',80,'cm','PRIVATE_MEASUREMENT_NOTE');
       insert into recovery_check_ins
        (id,user_id,recorded_at,sleep_duration_hours,sleep_quality,fatigue,soreness,stress,pain_interference,readiness,notes)
       values ($8,$2,now(),8,4,2,2,2,1,4,'PRIVATE_RECOVERY_NOTE');
       insert into workout_sessions
        (id,user_id,workout_template_id,started_at,ended_at,duration_minutes,status,notes,session_data)
       values ($9,$2,$1,now()-interval '1 hour',now(),60,'completed','PRIVATE_SESSION_NOTE',$10::jsonb);
       insert into workout_session_exercises
        (id,user_id,workout_session_id,exercise_id,exercise_name,exercise_order)
       values ($11,$2,$9,'bench','Bench Press',0);
       insert into workout_sets
        (id,user_id,workout_session_id,workout_session_exercise_id,exercise_id,exercise_name,set_order,weight,reps,completed)
       values ($12,$2,$9,$11,'bench','Bench Press',0,100,5,true);`,
      [
        templateId,
        client.user.id,
        JSON.stringify({ privateNote: 'PRIVATE_TEMPLATE_JSON' }),
        programId,
        JSON.stringify({ privateNote: 'PRIVATE_PROGRAM_JSON' }),
        randomUUID(),
        randomUUID(),
        randomUUID(),
        sessionId,
        JSON.stringify({ privateNote: 'PRIVATE_SESSION_JSON' }),
        sessionExerciseId,
        randomUUID(),
      ],
    );

    for (const scope of scopes) {
      const response = await getEvidence(trainer, relationship.id, scope);
      expect(response.statusCode).toBe(200);
      const serialized = response.body;
      expect(serialized).not.toContain('PRIVATE_');
      expect(serialized).not.toContain('revision');
      expect(serialized).not.toContain('deviceId');
      expect(serialized).not.toContain('updatedBy');
      expect(serialized).not.toContain('sessionData');
      expect(serialized).not.toContain('notes');
    }

    const history = (await getEvidence(trainer, relationship.id, 'workout_history_summary')).json() as any;
    expect(history.evidence.data[0]).toMatchObject({
      sessionId,
      exerciseCount: 1,
      completedSetCount: 1,
      volume: 500,
    });
  });

  it('allows only the active trainer to author idempotent human comments and both parties to read them', async () => {
    const client = await register('comment-client');
    const trainer = await register('comment-trainer');
    const stranger = await register('comment-stranger');
    const relationship = await invite(client, trainer, ['progress_summary']);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);
    const idempotencyKey = randomUUID();

    const clientWrite = await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/comments`,
      headers: bearer(client),
      payload: { body: 'Client cannot author trainer provenance', idempotencyKey: randomUUID() },
    });
    expect(clientWrite.statusCode).toBe(403);

    const create = () => app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/comments`,
      headers: bearer(trainer),
      payload: { body: 'Keep the current weekly structure.', idempotencyKey },
    });
    const first = await create();
    const replay = await create();
    expect(first.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect((first.json() as any).comment.id).toBe((replay.json() as any).comment.id);

    for (const actor of [client, trainer]) {
      const list = await app.inject({
        method: 'GET',
        url: `/v1/trainer/relationships/${relationship.id}/comments`,
        headers: bearer(actor),
      });
      expect(list.statusCode).toBe(200);
      expect((list.json() as any).comments).toHaveLength(1);
      expect((list.json() as any).comments[0]).toMatchObject({
        author: { role: 'trainer', displayName: 'comment-trainer' },
        body: 'Keep the current weekly structure.',
      });
    }
    expect((await app.inject({
      method: 'GET',
      url: `/v1/trainer/relationships/${relationship.id}/comments`,
      headers: bearer(stranger),
    })).statusCode).toBe(404);
  });

  it('blocks reads and new comments immediately after revoke and cascades comments on deletion', async () => {
    const client = await register('revoke-client');
    const trainer = await register('revoke-trainer');
    const relationship = await invite(client, trainer, ['progress_summary']);
    expect((await accept(trainer, relationship.id)).statusCode).toBe(200);
    expect((await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/comments`,
      headers: bearer(trainer),
      payload: { body: 'Before revoke', idempotencyKey: randomUUID() },
    })).statusCode).toBe(200);
    expect((await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/revoke`,
      headers: bearer(client),
    })).statusCode).toBe(200);
    expect((await getEvidence(trainer, relationship.id, 'progress_summary')).statusCode).toBe(403);
    expect((await app.inject({
      method: 'POST',
      url: `/v1/trainer/relationships/${relationship.id}/comments`,
      headers: bearer(trainer),
      payload: { body: 'After revoke', idempotencyKey: randomUUID() },
    })).statusCode).toBe(403);

    await pool!.query('delete from users where id = $1;', [client.user.id]);
    const count = await pool!.query<{ count: string }>(
      'select count(*)::text as count from trainer_comments where relationship_id = $1;',
      [relationship.id],
    );
    expect(count.rows[0]?.count).toBe('0');
  });
});
