import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';

import { createApp } from '../../src/app/createApp.js';
import { createDatabase, type Database } from '../../src/db/client.js';
import type {
  ContentModerationProvider,
  TextModerationInput,
  TextModerationProviderResult,
} from '../../src/modules/content-moderation/index.js';

export type TestUser = {
  user: { id: string; email: string };
  accessToken: string;
};

export class FixtureModerationProvider implements ContentModerationProvider {
  readonly calls: TextModerationInput[] = [];

  constructor(
    private readonly responder: (
      input: TextModerationInput,
    ) => TextModerationProviderResult | Promise<TextModerationProviderResult>,
  ) {}

  async moderateText(
    input: TextModerationInput,
  ): Promise<TextModerationProviderResult> {
    this.calls.push(input);
    return this.responder(input);
  }
}

export const completedModeration = (
  categories: Array<Record<string, unknown>> = [],
): TextModerationProviderResult => ({
  status: 'completed',
  provider: 'private-fixture-provider',
  model: 'private-fixture-model',
  latencyMs: 4,
  output: {
    schemaVersion: 1,
    policyVersion: 'social-text-v1',
    categories,
  },
});

export const moderationSignal = (
  category: string,
  confidence: 'none' | 'low' | 'medium' | 'high',
  severity: 'none' | 'low' | 'medium' | 'high' | 'critical',
  reasonCodes: string[],
): Record<string, unknown> => ({
  category,
  confidence,
  severity,
  reasonCodes,
});

export class SocialContentModerationFixture {
  readonly apps: FastifyInstance[] = [];
  adminPool!: Pool;
  pool!: Pool;
  db!: Database;
  databaseUrl!: string;
  disabledApp!: FastifyInstance;

  constructor(
    private readonly baseDatabaseUrl: string | undefined,
    private readonly databaseName = `smart_fitness_backend_content_moderation_${randomUUID().replaceAll('-', '')}`,
  ) {}

  async setup(): Promise<void> {
    if (!this.baseDatabaseUrl) {
      throw new Error(
        'DATABASE_URL is required for moderation PostgreSQL tests',
      );
    }
    const testUrl = new URL(this.baseDatabaseUrl);
    testUrl.pathname = `/${this.databaseName}`;
    this.databaseUrl = testUrl.toString();
    const adminUrl = new URL(this.baseDatabaseUrl);
    adminUrl.pathname = '/postgres';
    this.adminPool = new Pool({ connectionString: adminUrl.toString() });

    const { rows } = await this.adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [this.databaseName],
    );
    if (!rows[0]?.exists) {
      await this.adminPool.query(`create database ${this.databaseName};`);
    }

    const resetPool = new Pool({ connectionString: this.databaseUrl });
    await resetPool.query(
      'drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public;',
    );
    await resetPool.end();
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: this.databaseUrl },
      stdio: 'inherit',
    });

    const database = createDatabase(this.databaseUrl);
    this.pool = database.pool;
    this.db = database.db;
    this.disabledApp = this.createApp(false);
  }

  async reset(): Promise<void> {
    await this.pool.query('truncate users restart identity cascade;');
  }

  createApp(
    enforcementEnabled: boolean,
    provider?: ContentModerationProvider,
  ): FastifyInstance {
    const app = createApp({
      config: {
        NODE_ENV: 'test',
        PORT: 3000,
        HOST: '127.0.0.1',
        DATABASE_URL: this.databaseUrl,
        LOG_LEVEL: 'silent',
        APP_VERSION: '1.0.0-test',
        SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: enforcementEnabled,
        SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS: 2,
      },
      db: this.db,
      ...(provider ? { contentModerationProvider: provider } : {}),
    });
    this.apps.push(app);
    return app;
  }

  async close(): Promise<void> {
    while (this.apps.length) await this.apps.pop()?.close();
    await this.pool?.end();
    await this.adminPool?.end();
  }

  auth(token: string): { authorization: string } {
    return { authorization: `Bearer ${token}` };
  }

  async register(
    username: string,
    password = 'StrongPass123!',
  ): Promise<TestUser> {
    const response = await this.disabledApp.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${username}-${randomUUID()}@example.com`,
        password,
        displayName: username,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    if (response.statusCode !== 200) {
      throw new Error(`Registration failed: ${response.body}`);
    }
    const user = response.json() as TestUser;
    const profile = await this.disabledApp.inject({
      method: 'PUT',
      url: '/v1/social/profile',
      headers: this.auth(user.accessToken),
      payload: { username, displayName: username, visibility: 'public' },
    });
    if (profile.statusCode !== 200) {
      throw new Error(`Profile creation failed: ${profile.body}`);
    }
    return user;
  }

  async createWorkout(userId: string): Promise<string> {
    const sessionId = randomUUID();
    const exerciseId = randomUUID();
    await this.pool.query(
      `insert into workout_sessions
       (id, user_id, started_at, ended_at, duration_minutes, status,
        session_data, revision, updated_by)
       values ($1, $2, now() - interval '30 minutes', now(), 30,
        'completed', '{"workoutTitle":"Moderation workout"}'::jsonb, 1, $2);`,
      [sessionId, userId],
    );
    await this.pool.query(
      `insert into workout_session_exercises
       (id, user_id, workout_session_id, exercise_id, exercise_name,
        exercise_order)
       values ($1, $2, $3, 'bench-press', 'Bench Press', 0);`,
      [exerciseId, userId, sessionId],
    );
    await this.pool.query(
      `insert into workout_sets
       (id, user_id, workout_session_id, workout_session_exercise_id,
        exercise_id, exercise_name, set_order, weight, reps, completed)
       values ($1, $2, $3, $4, 'bench-press', 'Bench Press', 0, 80, 8, true);`,
      [randomUUID(), userId, sessionId, exerciseId],
    );
    return sessionId;
  }

  async createPost(
    app: FastifyInstance,
    user: TestUser,
    sourceWorkoutSessionId: string,
    input: { caption: string; idempotencyKey?: string },
  ) {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/social/workout-posts',
      headers: this.auth(user.accessToken),
      payload: {
        sourceWorkoutSessionId,
        caption: input.caption,
        idempotencyKey: input.idempotencyKey ?? `post-${randomUUID()}`,
        share: {
          title: true,
          duration: true,
          exercises: true,
          sets: true,
          load: false,
          repetitions: true,
          rpe: false,
          volume: true,
        },
      },
    });
    if (app === this.disabledApp && response.statusCode !== 200) {
      throw new Error(
        `Disabled moderation changed Social behavior: ${response.body}`,
      );
    }
    return response;
  }
}
