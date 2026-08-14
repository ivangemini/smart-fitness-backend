import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { createPushDeviceRegistrationStore } from '../src/modules/push-delivery/registration-store.js';
import { PushDeliveryOutboxRepository } from '../src/repositories/push-delivery-outbox-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

runDbTests('push delivery outbox PostgreSQL lifecycle', () => {
  const { pool, db } = createDatabase(databaseUrl ?? '');
  const outbox = new PushDeliveryOutboxRepository(db);
  const registrations = createPushDeviceRegistrationStore(db);

  afterAll(async () => {
    await pool.end();
  });

  it('deduplicates jobs, fences claims and preserves a rotated credential', async () => {
    const userId = randomUUID();
    const deviceId = `push-worker-${randomUUID()}`;
    const email = `push-worker-${randomUUID()}@example.com`;
    await pool.query(
      `insert into users (id, email, password_hash)
       values ($1, $2, $3);`,
      [userId, email, 'test-password-hash'],
    );

    const oldRegistration = await registrations.upsert({
      userId,
      deviceId,
      platform: 'ios',
      provider: 'apns',
      token: `old-token-${randomUUID()}`,
    });
    const now = new Date('2026-08-14T12:00:00.000Z');
    const message = {
      idempotencyKey: `notification-${randomUUID()}`,
      userId,
      title: 'Workout update',
      body: 'Your friend reacted to your workout.',
      destination: '/social/notifications',
    };

    const first = await outbox.enqueue({ deviceId, message, now });
    const replay = await outbox.enqueue({ deviceId, message, now });
    expect(replay.id).toBe(first.id);

    const firstClaimToken = randomUUID();
    const firstClaim = await outbox.claim({
      jobId: first.id,
      claimToken: firstClaimToken,
      now,
      leaseExpiresAt: new Date(now.getTime() + 60_000),
    });
    expect(firstClaim?.attemptCount).toBe(1);

    const competingClaim = await outbox.claim({
      jobId: first.id,
      claimToken: randomUUID(),
      now: new Date(now.getTime() + 1_000),
      leaseExpiresAt: new Date(now.getTime() + 61_000),
    });
    expect(competingClaim).toBeNull();
    expect(
      await outbox.markDelivered({
        jobId: first.id,
        claimToken: randomUUID(),
        now,
      }),
    ).toBe(false);

    const newRegistration = await registrations.upsert({
      userId,
      deviceId,
      platform: 'ios',
      provider: 'apns',
      token: `new-token-${randomUUID()}`,
    });
    expect(
      await outbox.resolveInvalidToken({
        jobId: first.id,
        claimToken: firstClaimToken,
        registration: oldRegistration,
        errorCode: 'apns_unregistered',
        now: new Date(now.getTime() + 2_000),
      }),
    ).toBe('registration_rotated');

    const activeAfterRotation = await registrations.getActiveForDevice(
      userId,
      deviceId,
    );
    expect(activeAfterRotation?.token).toBe(newRegistration.token);
    const afterRotation = await pool.query<{
      status: string;
      attempt_count: number;
      last_error_code: string | null;
    }>(
      `select status, attempt_count, last_error_code
       from push_delivery_outbox where id = $1;`,
      [first.id],
    );
    expect(afterRotation.rows[0]).toMatchObject({
      status: 'retryable',
      attempt_count: 0,
      last_error_code: 'registration_rotated',
    });

    const secondClaimToken = randomUUID();
    const secondClaim = await outbox.claim({
      jobId: first.id,
      claimToken: secondClaimToken,
      now: new Date(now.getTime() + 3_000),
      leaseExpiresAt: new Date(now.getTime() + 63_000),
    });
    expect(secondClaim?.attemptCount).toBe(1);
    expect(
      await outbox.resolveInvalidToken({
        jobId: first.id,
        claimToken: secondClaimToken,
        registration: newRegistration,
        errorCode: 'apns_unregistered',
        now: new Date(now.getTime() + 4_000),
      }),
    ).toBe('invalidated');

    expect(await registrations.getActiveForDevice(userId, deviceId)).toBeNull();
    const terminal = await pool.query<{
      status: string;
      terminal_at: Date | null;
      last_error_code: string | null;
    }>(
      `select status, terminal_at, last_error_code
       from push_delivery_outbox where id = $1;`,
      [first.id],
    );
    expect(terminal.rows[0]?.status).toBe('terminal');
    expect(terminal.rows[0]?.terminal_at).not.toBeNull();
    expect(terminal.rows[0]?.last_error_code).toBe('apns_unregistered');

    await pool.query('delete from users where id = $1;', [userId]);
    const remaining = await pool.query<{ count: string }>(
      'select count(*)::text as count from push_delivery_outbox where user_id = $1;',
      [userId],
    );
    expect(remaining.rows[0]?.count).toBe('0');
  });
});
