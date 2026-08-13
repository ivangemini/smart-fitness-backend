import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';

import { createApp } from '../../src/app/createApp.js';
import { createDatabase, type Database } from '../../src/db/client.js';
import type { ManagedMediaDeliveryProvider } from '../../src/modules/media-delivery/index.js';
import { DeterministicMemoryObjectStorageProvider } from '../../src/modules/object-storage/index.js';
import { SocialMediaImageValidator } from '../../src/modules/social-media/index.js';
import type { SignedPrivateUploadDto } from '../../src/modules/social-media/upload-contracts.js';

process.env.AUTH_ACCESS_TOKEN_SECRET ??=
  'media-upload-fixture-access-secret-000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET ??=
  'media-upload-fixture-refresh-secret-00000000001';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS ??= '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS ??= '3600';
process.env.AUTH_ISSUER ??= 'smart-fitness-backend';
process.env.AUTH_AUDIENCE ??= 'smart-fitness-backend';

export type MediaTestUser = {
  user: { id: string; email: string };
  accessToken: string;
};

export class SocialMediaUploadFixture {
  readonly apps: FastifyInstance[] = [];
  adminPool!: Pool;
  pool!: Pool;
  db!: Database;
  databaseUrl!: string;
  authApp!: FastifyInstance;

  constructor(
    private readonly baseDatabaseUrl: string | undefined,
    private readonly databaseName = `smart_fitness_backend_media_upload_${randomUUID().replaceAll('-', '')}`,
  ) {}

  async setup(): Promise<void> {
    if (!this.baseDatabaseUrl) {
      throw new Error('DATABASE_URL is required for media upload tests');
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
    this.authApp = this.createApp(false);
  }

  async reset(): Promise<void> {
    await this.pool.query('truncate users restart identity cascade;');
  }

  createApp(
    uploadsEnabled: boolean,
    storage?: DeterministicMemoryObjectStorageProvider,
    delivery?: ManagedMediaDeliveryProvider,
  ): FastifyInstance {
    const app = createApp({
      config: {
        NODE_ENV: 'test',
        PORT: 3000,
        HOST: '127.0.0.1',
        DATABASE_URL: this.databaseUrl,
        LOG_LEVEL: 'silent',
        APP_VERSION: '1.0.0-test',
        SOCIAL_MEDIA_UPLOADS_ENABLED: uploadsEnabled,
        SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: false,
      },
      db: this.db,
      ...(storage ? { objectStorageProvider: storage } : {}),
      ...(delivery ? { mediaDeliveryProvider: delivery } : {}),
      socialMediaImageValidator: new SocialMediaImageValidator(),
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

  async register(name: string): Promise<MediaTestUser> {
    const response = await this.authApp.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${name}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: name,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    if (response.statusCode !== 200) {
      throw new Error(`Registration failed: ${response.body}`);
    }
    return response.json() as MediaTestUser;
  }

  async createUpload(
    app: FastifyInstance,
    user: MediaTestUser,
    input: {
      assetType?: 'avatar' | 'workout_post_image';
      mediaType?: 'image/jpeg' | 'image/png' | 'image/heic' | 'image/heif';
      byteSize: number;
      idempotencyKey?: string;
    },
  ) {
    return app.inject({
      method: 'POST',
      url: '/v1/social/media/uploads',
      headers: this.auth(user.accessToken),
      payload: {
        schemaVersion: 1,
        assetType: input.assetType ?? 'avatar',
        mediaType: input.mediaType ?? 'image/png',
        byteSize: input.byteSize,
        idempotencyKey: input.idempotencyKey ?? `media-${randomUUID()}`,
      },
    });
  }

  toSignedUpload(upload: SignedPrivateUploadDto) {
    return { ...upload, expiresAt: new Date(upload.expiresAt) };
  }
}
