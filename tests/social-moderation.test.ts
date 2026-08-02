import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import {
  createSocialModerationService,
  SocialModerationServiceError,
} from '../src/services/social-moderation/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_social_moderation_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

type AuditRow = {
  operator_id: string;
  action: string;
  from_status: string;
  to_status: string;
  reason_code: string;
};

runTests('social moderation operations', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const database = testDatabaseUrl
    ? createDatabase(testDatabaseUrl.toString())
    : null;
  const pool = database?.pool ?? null;
  const service = database ? createSocialModerationService(database.db) : null;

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
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      `truncate social_moderation_actions, social_reports, users
       restart identity cascade;`,
    );
  });

  afterAll(async () => {
    await pool?.end();
    await adminPool?.end();
  });

  const createReport = async (
    status: 'received' | 'reviewing' | 'actioned' | 'dismissed' = 'received',
  ): Promise<{ id: string; reporterId: string; targetId: string }> => {
    const reporterId = randomUUID();
    const targetId = randomUUID();
    await pool!.query(
      `insert into users (id, email, password_hash, display_name)
       values
        ($1, $2, 'x', 'Reporter'),
        ($3, $4, 'x', 'Target');`,
      [
        reporterId,
        `${reporterId}@example.com`,
        targetId,
        `${targetId}@example.com`,
      ],
    );
    const { rows } = await pool!.query<{ id: string }>(
      `insert into social_reports
       (reporter_user_id, target_type, target_user_id, reason, status,
        dedupe_key, snapshot_version, target_snapshot)
       values ($1, 'profile', $2, 'spam', $3, $4, 1, $5::jsonb)
       returning id;`,
      [
        reporterId,
        targetId,
        status,
        `profile:${targetId}`,
        JSON.stringify({
          schemaVersion: 1,
          targetType: 'profile',
          profile: {
            username: 'reported_user',
            displayName: 'Reported User',
            bio: null,
            avatarUrl: null,
            visibility: 'public',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        }),
      ],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Report was not created');
    return { id, reporterId, targetId };
  };

  it('lists a bounded queue without reporter or target identifiers', async () => {
    const first = await createReport();
    await createReport();
    await createReport('reviewing');

    const items = await service!.listReports('received', 1);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: first.id,
      targetType: 'profile',
      reason: 'spam',
      status: 'received',
      targetSnapshot: {
        schemaVersion: 1,
        targetType: 'profile',
      },
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    const serialized = JSON.stringify(items);
    expect(serialized).not.toContain(first.reporterId);
    expect(serialized).not.toContain(first.targetId);
  });

  it('runs explicit status transitions and appends audit actions', async () => {
    const report = await createReport();

    await expect(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'reviewing',
        operatorId: 'moderator.one',
        reasonCode: 'triage',
      }),
    ).resolves.toMatchObject({ status: 'reviewing' });
    await expect(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'actioned',
        operatorId: 'moderator.one',
        reasonCode: 'policy_violation',
      }),
    ).resolves.toMatchObject({ status: 'actioned' });
    await expect(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'reviewing',
        operatorId: 'moderator.two',
        reasonCode: 'reopened',
      }),
    ).resolves.toMatchObject({ status: 'reviewing' });
    await expect(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'dismissed',
        operatorId: 'moderator.two',
        reasonCode: 'insufficient_evidence',
      }),
    ).resolves.toMatchObject({ status: 'dismissed' });

    const { rows } = await pool!.query<AuditRow>(
      `select operator_id, action, from_status, to_status, reason_code
       from social_moderation_actions
       where report_id = $1
       order by created_at, id;`,
      [report.id],
    );
    expect(rows).toEqual([
      {
        operator_id: 'moderator.one',
        action: 'claim',
        from_status: 'received',
        to_status: 'reviewing',
        reason_code: 'triage',
      },
      {
        operator_id: 'moderator.one',
        action: 'resolve_actioned',
        from_status: 'reviewing',
        to_status: 'actioned',
        reason_code: 'policy_violation',
      },
      {
        operator_id: 'moderator.two',
        action: 'reopen',
        from_status: 'actioned',
        to_status: 'reviewing',
        reason_code: 'reopened',
      },
      {
        operator_id: 'moderator.two',
        action: 'resolve_dismissed',
        from_status: 'reviewing',
        to_status: 'dismissed',
        reason_code: 'insufficient_evidence',
      },
    ]);
  });

  it('rejects invalid inputs, transitions, reasons, and missing reports', async () => {
    const report = await createReport();
    const expectCode = async (
      promise: Promise<unknown>,
      code: string,
    ): Promise<void> => {
      await expect(promise).rejects.toMatchObject({ code });
    };

    await expectCode(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'actioned',
        operatorId: 'moderator.one',
        reasonCode: 'policy_violation',
      }),
      'SOCIAL_MODERATION_INVALID_TRANSITION',
    );
    await expectCode(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'reviewing',
        operatorId: 'moderator.one',
        reasonCode: 'other',
      }),
      'SOCIAL_MODERATION_INVALID_TRANSITION',
    );
    await expectCode(
      service!.transitionReport({
        reportId: report.id,
        toStatus: 'reviewing',
        operatorId: 'x',
        reasonCode: 'triage',
      }),
      'SOCIAL_MODERATION_INVALID_INPUT',
    );
    await expectCode(
      service!.transitionReport({
        reportId: randomUUID(),
        toStatus: 'reviewing',
        operatorId: 'moderator.one',
        reasonCode: 'triage',
      }),
      'SOCIAL_MODERATION_REPORT_NOT_FOUND',
    );
    await expect(service!.listReports('received', 101)).rejects.toBeInstanceOf(
      SocialModerationServiceError,
    );
  });

  it('allows only one concurrent transition and one audit action', async () => {
    const report = await createReport();
    const input = {
      reportId: report.id,
      toStatus: 'reviewing' as const,
      operatorId: 'moderator.concurrent',
      reasonCode: 'triage' as const,
    };

    const results = await Promise.allSettled([
      service!.transitionReport(input),
      service!.transitionReport(input),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    const count = await pool!.query<{ count: string }>(
      `select count(*)::text as count
       from social_moderation_actions
       where report_id = $1;`,
      [report.id],
    );
    expect(Number(count.rows[0]?.count)).toBe(1);
  });

  it('keeps actions append-only while allowing report cascade cleanup', async () => {
    const report = await createReport();
    await service!.transitionReport({
      reportId: report.id,
      toStatus: 'reviewing',
      operatorId: 'moderator.audit',
      reasonCode: 'triage',
    });

    await expect(
      pool!.query(
        `update social_moderation_actions
         set operator_id = 'moderator.changed'
         where report_id = $1;`,
        [report.id],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool!.query(
        'delete from social_moderation_actions where report_id = $1;',
        [report.id],
      ),
    ).rejects.toMatchObject({ code: '55000' });

    await pool!.query('delete from social_reports where id = $1;', [report.id]);
    const count = await pool!.query<{ count: string }>(
      `select count(*)::text as count
       from social_moderation_actions
       where report_id = $1;`,
      [report.id],
    );
    expect(Number(count.rows[0]?.count)).toBe(0);
  });
});
