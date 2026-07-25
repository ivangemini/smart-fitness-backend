import { describe, expect, it } from 'vitest';

import {
  buildCoachApplicationProvenance,
  createCoachSourceRevisionFingerprint,
} from './application-provenance.js';

const targetId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const templateId = '33333333-3333-4333-8333-333333333333';

describe('Coach application provenance', () => {
  it('creates the same fingerprint regardless of source order', () => {
    const left = createCoachSourceRevisionFingerprint([
      { entityType: 'workout_session', entityId: sessionId, revision: 9 },
      { entityType: 'nutrition_target', entityId: targetId, revision: 4 },
    ]);
    const right = createCoachSourceRevisionFingerprint([
      { entityType: 'nutrition_target', entityId: targetId, revision: 4 },
      { entityType: 'workout_session', entityId: sessionId, revision: 9 },
    ]);

    expect(left).toBe(right);
    expect(left).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('changes the fingerprint when a source revision changes', () => {
    const original = createCoachSourceRevisionFingerprint([
      { entityType: 'nutrition_target', entityId: targetId, revision: 4 },
    ]);
    const stale = createCoachSourceRevisionFingerprint([
      { entityType: 'nutrition_target', entityId: targetId, revision: 5 },
    ]);

    expect(stale).not.toBe(original);
  });

  it('builds bounded immutable source-to-entity provenance', () => {
    expect(
      buildCoachApplicationProvenance({
        sources: [
          { entityType: 'workout_session', entityId: sessionId, revision: 9 },
        ],
        appliedEntity: {
          entityType: 'workout_template',
          entityId: templateId,
          revision: 12,
        },
      }),
    ).toEqual({
      schemaVersion: 1,
      sourceFingerprint: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      sources: [
        { entityType: 'workout_session', entityId: sessionId, revision: 9 },
      ],
      appliedEntity: {
        entityType: 'workout_template',
        entityId: templateId,
        revision: 12,
      },
    });
  });

  it('rejects duplicate identities and unsafe revisions', () => {
    expect(() =>
      createCoachSourceRevisionFingerprint([
        { entityType: 'nutrition_target', entityId: targetId, revision: 4 },
        { entityType: 'nutrition_target', entityId: targetId, revision: 5 },
      ]),
    ).toThrow('duplicate source entities');
    expect(() =>
      createCoachSourceRevisionFingerprint([
        { entityType: 'nutrition_target', entityId: targetId, revision: -1 },
      ]),
    ).toThrow('non-negative safe integer');
  });
});
