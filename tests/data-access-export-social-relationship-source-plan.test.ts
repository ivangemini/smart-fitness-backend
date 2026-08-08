import { describe, expect, it } from 'vitest';

import { SOCIAL_EXPORT_AUDIT_RULES } from '../src/privacy/data-access-export-social-audit.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS,
  DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS,
  SOCIAL_FOLLOW_REQUEST_SOURCE_ORDER,
  SOCIAL_FOLLOW_SOURCE_ORDER,
  SOCIAL_RELATIONSHIP_SOURCE_PLAN,
  SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID,
} from '../src/privacy/data-access-export-social-relationship-source-plan.js';

describe('Social relationship export source plan', () => {
  it('defines one bounded repeatable-read snapshot for outgoing relationships', () => {
    expect(SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID).toBe(
      'outgoing_social_relationships_bounded_repeatable_read_source_plan',
    );
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOWS).toBe(5_000);
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_FOLLOW_REQUESTS).toBe(5_000);
    expect(SOCIAL_FOLLOW_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_FOLLOW_REQUEST_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_RELATIONSHIP_SOURCE_PLAN).toMatchObject({
      tables: ['social_follows', 'social_follow_requests'],
      ownerRequirement: 'active_authenticated_owner',
      rowSelection: 'owner_is_actor_only',
      transactionAccessMode: 'read_only',
      transactionIsolationLevel: 'repeatable_read',
      sharedSnapshotAcrossTables: true,
      internalTieBreakerExported: false,
      maxFollows: 5_000,
      maxFollowRequests: 5_000,
      overflowBehavior: 'fail_closed_entire_relationship_source',
      paginationBehavior: 'no_silent_truncation',
      profileJoinRequired: false,
      counterpartRepresentation: 'omit',
      incomingRelationshipDisclosure: 'permanently_excluded',
      incomingRequestDisclosure: 'permanently_excluded',
      followRequestHistorySemantics: 'current_pending_rows_only',
      sourceImplementationAllowed: false,
    });
  });

  it('marks both relationship tables bounded at contract level', () => {
    for (const table of ['social_follows', 'social_follow_requests'] as const) {
      expect(
        SOCIAL_EXPORT_AUDIT_RULES.find((rule) => rule.table === table),
      ).toMatchObject({
        readiness: 'bounded_projection_ready',
        unresolvedDecisions: [],
      });
    }
  });
});
