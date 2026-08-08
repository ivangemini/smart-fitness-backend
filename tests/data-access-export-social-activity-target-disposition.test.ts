import { describe, expect, it } from 'vitest';

import { SOCIAL_EXPORT_AUDIT_RULES } from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES,
  SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
  SOCIAL_ACTIVITY_TARGET_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-activity-target-disposition.js';

describe('Social workout-activity target export policy', () => {
  it('omits target post and author representation for reactions and comments', () => {
    expect(SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID).toBe(
      'workout_activity_target_reference_omitted',
    );
    expect(SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES).toHaveLength(2);
    for (const rule of SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES) {
      expect(rule).toMatchObject({
        rowSelection: 'owner_is_actor_only',
        targetPostRepresentation: 'omit',
        targetAuthorRepresentation: 'omit',
        targetLifecycleSemantics: 'unresolved',
        sourceImplementationAllowed: false,
      });
    }
    expect(SOCIAL_ACTIVITY_TARGET_REMAINING_BLOCKERS).toEqual([
      'deleted_or_inaccessible_target_semantics',
      'deterministic_bounds_and_snapshot_semantics',
    ]);
  });

  it('removes target-reference representation from both audit blocker lists', () => {
    for (const table of [
      'social_workout_reactions',
      'social_workout_comments',
    ] as const) {
      const auditRule = SOCIAL_EXPORT_AUDIT_RULES.find(
        (rule) => rule.table === table,
      );
      expect(auditRule?.unresolvedDecisions).toEqual([
        'deleted_or_inaccessible_target_semantics',
      ]);
      expect(auditRule?.excludedDataClasses).toEqual(
        expect.arrayContaining([
          'target_post_internal_id',
          'target_post_representation',
          'target_author_representation',
        ]),
      );
    }
  });
});
