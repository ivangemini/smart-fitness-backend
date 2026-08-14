import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  storyInteractionPushDestination,
  storyInteractionPushIdempotencyKey,
} from '../src/modules/push-delivery/story-interaction-signature.js';
import { createRepositoryLayer } from '../src/repositories/index.js';
import { SocialMediaUploadFixture } from './helpers/social-media-upload-fixture.js';

const databaseUrl = process.env.DATABASE_URL;
const runTests = databaseUrl ? describe : describe.skip;

runTests('Story push preference opt-out', () => {
  const fixture = new SocialMediaUploadFixture(
    databaseUrl,
    'smart_fitness_backend_story_push_opt_out_test',
  );

  beforeAll(async () => fixture.setup(), 120_000);
  beforeEach(async () => fixture.reset());
  afterAll(async () => fixture.close());

  it('terminalizes only undelivered Story interaction jobs and fences a stale claim', async () => {
    const owner = await fixture.register('story_push_opt_out_owner');
    const repositories = createRepositoryLayer(fixture.db);
    const queuedAt = new Date('2026-08-15T00:00:00.000Z');

    const pendingStory = await repositories.pushDeliveryOutbox.enqueue({
      deviceId: 'device-story-pending',
      message: {
        userId: owner.user.id,
        idempotencyKey: storyInteractionPushIdempotencyKey(randomUUID()),
        title: 'Smart Fitness',
        body: 'You have new Story activity.',
        destination: storyInteractionPushDestination(randomUUID()),
      },
      now: queuedAt,
    });
    const claimableStory = await repositories.pushDeliveryOutbox.enqueue({
      deviceId: 'device-story-claimed',
      message: {
        userId: owner.user.id,
        idempotencyKey: storyInteractionPushIdempotencyKey(randomUUID()),
        title: 'Smart Fitness',
        body: 'You have new Story activity.',
        destination: storyInteractionPushDestination(randomUUID()),
      },
      now: queuedAt,
    });
    const sameKeyOtherDestination =
      await repositories.pushDeliveryOutbox.enqueue({
        deviceId: 'device-other-destination',
        message: {
          userId: owner.user.id,
          idempotencyKey: storyInteractionPushIdempotencyKey(randomUUID()),
          title: 'Smart Fitness',
          body: 'Other activity.',
          destination: `/social/workout/${randomUUID()}`,
        },
        now: queuedAt,
      });
    const otherKeyStoryDestination =
      await repositories.pushDeliveryOutbox.enqueue({
        deviceId: 'device-other-key',
        message: {
          userId: owner.user.id,
          idempotencyKey: `other_notification:${randomUUID()}`,
          title: 'Smart Fitness',
          body: 'Other activity.',
          destination: storyInteractionPushDestination(randomUUID()),
        },
        now: queuedAt,
      });

    const claimToken = randomUUID();
    const claimed = await repositories.pushDeliveryOutbox.claim({
      jobId: claimableStory.id,
      claimToken,
      now: queuedAt,
      leaseExpiresAt: new Date(queuedAt.getTime() + 60_000),
    });
    expect(claimed?.status).toBe('claimed');

    const enable = await fixture.authApp.inject({
      method: 'PUT',
      url: '/v1/social/stories/push-preference',
      headers: fixture.auth(owner.accessToken),
      payload: { schemaVersion: 1, requestedEnabled: true },
    });
    expect(enable.statusCode).toBe(200);
    expect(enable.json()).toMatchObject({ requestedEnabled: true });

    const disable = await fixture.authApp.inject({
      method: 'PUT',
      url: '/v1/social/stories/push-preference',
      headers: fixture.auth(owner.accessToken),
      payload: { schemaVersion: 1, requestedEnabled: false },
    });
    expect(disable.statusCode).toBe(200);
    expect(disable.json()).toMatchObject({
      requestedEnabled: false,
      effectiveEnabled: false,
    });

    const ids = [
      pendingStory.id,
      claimableStory.id,
      sameKeyOtherDestination.id,
      otherKeyStoryDestination.id,
    ];
    const { rows } = await fixture.pool.query<{
      id: string;
      status: string;
      claim_token: string | null;
      last_error_code: string | null;
      terminal_at: Date | null;
    }>(
      `select id, status, claim_token, last_error_code, terminal_at
       from push_delivery_outbox
       where id = any($1::uuid[]);`,
      [ids],
    );
    const byId = new Map(rows.map((row) => [row.id, row]));

    for (const id of [pendingStory.id, claimableStory.id]) {
      expect(byId.get(id)).toMatchObject({
        status: 'terminal',
        claim_token: null,
        last_error_code: 'preference_disabled',
      });
      expect(byId.get(id)?.terminal_at).toBeInstanceOf(Date);
    }
    expect(byId.get(sameKeyOtherDestination.id)).toMatchObject({
      status: 'pending',
      last_error_code: null,
    });
    expect(byId.get(otherKeyStoryDestination.id)).toMatchObject({
      status: 'pending',
      last_error_code: null,
    });

    await expect(
      repositories.pushDeliveryOutbox.markDelivered({
        jobId: claimableStory.id,
        claimToken,
        now: new Date(queuedAt.getTime() + 1_000),
      }),
    ).resolves.toBe(false);
  });
});
