import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS,
  SOCIAL_ACTIVITY_SOURCE_PLAN,
  SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID,
  SOCIAL_COMMENT_SOURCE_ORDER,
  SOCIAL_REACTION_SOURCE_ORDER,
} from '../src/privacy/data-access-export-social-activity-source-plan.js';
import {
  SOCIAL_EXPORT_AUDIT_RULES,
  SOCIAL_EXPORT_GLOBAL_BLOCKERS,
} from '../src/privacy/data-access-export-social-audit.js';

describe('Social workout-activity export source plan', () => {
  it('defines bounded repeatable-read activity and eligibility semantics', () => {
    expect(SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID).toBe(
      'owner_authored_social_activity_bounded_repeatable_read_source_plan',
    );
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_REACTIONS).toBe(5_000);
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_COMMENTS).toBe(5_000);
    expect(SOCIAL_REACTION_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_COMMENT_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_ACTIVITY_SOURCE_PLAN).toMatchObject({
      tables: ['social_workout_reactions', 'social_workout_comments'],
      ownerRequirement: 'active_authenticated_owner',
      rowSelection: 'owner_is_actor_only',
      transactionAccessMode: 'read_only',
      transactionIsolationLevel: 'repeatable_read',
      sharedSnapshotAcrossTablesAndEligibility: true,
      internalTieBreakerExported: false,
      maxReactions: 5_000,
      maxComments: 5_000,
      overflowBehavior: 'fail_closed_entire_activity_source',
      paginationBehavior: 'no_silent_truncation',
      eligibilityBoundAppliesAfterReadableTargetPredicate: true,
      targetPostMustBeActive: true,
      targetPostMustNotBeModerationRestricted: true,
      targetAuthorProfileMustExist: true,
      targetAuthorProfileMustNotBeModerationRestricted: true,
      blockedRelationshipBehavior: 'exclude_activity',
      privateTargetBehavior: 'require_current_follow_or_self_author',
      inaccessibleTargetBehavior: 'exclude_activity',
      targetRepresentation: 'omit',
      eligibilityDataExported: false,
      sourceImplementationAllowed: false,
    });
  });

  it('marks activity tables bounded and clears global audit blockers', () => {
    for (const table of [
      'social_workout_reactions',
      'social_workout_comments',
    ] as const) {
      expect(
        SOCIAL_EXPORT_AUDIT_RULES.find((rule) => rule.table === table),
      ).toMatchObject({
        readiness: 'bounded_projection_ready',
        unresolvedDecisions: [],
      });
    }
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toEqual([]);
  });
});
