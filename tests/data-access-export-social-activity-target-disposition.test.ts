import { describe, expect, it } from 'vitest';

import { SOCIAL_EXPORT_AUDIT_RULES } from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES,
  SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID,
  SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
  SOCIAL_ACTIVITY_TARGET_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-activity-target-disposition.js';

describe('Social workout-activity target export policy', () => {
  it('omits target identity and requires a currently readable target', () => {
    expect(SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID).toBe(
      'workout_activity_target_reference_omitted',
    );
    expect(SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID).toBe(
      'workout_activity_requires_readable_target_at_snapshot',
    );
    expect(SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES).toHaveLength(2);
    for (const rule of SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES) {
      expect(rule).toMatchObject({
        rowSelection: 'owner_is_actor_only',
        targetPostRepresentation: 'omit',
        targetAuthorRepresentation: 'omit',
        targetLifecycleSemantics: 'current_readable_target_only',
        deletedTargetBehavior: 'exclude_activity',
        inaccessibleTargetBehavior: 'exclude_activity',
        sourceImplementationAllowed: false,
      });
    }
    expect(SOCIAL_ACTIVITY_TARGET_REMAINING_BLOCKERS).toEqual([
      'deterministic_bounds_and_snapshot_semantics',
    ]);
  });

  it('keeps both activity tables policy-resolved after source planning', () => {
    for (const table of [
      'social_workout_reactions',
      'social_workout_comments',
    ] as const) {
      const auditRule = SOCIAL_EXPORT_AUDIT_RULES.find(
        (rule) => rule.table === table,
      );
      expect(auditRule).toMatchObject({
        readiness: 'bounded_projection_ready',
        unresolvedDecisions: [],
      });
      expect(auditRule?.excludedDataClasses).toEqual(
        expect.arrayContaining([
          'target_post_internal_id',
          'target_post_representation',
          'target_author_representation',
          'activity_on_deleted_or_inaccessible_target',
        ]),
      );
    }
  });
});
