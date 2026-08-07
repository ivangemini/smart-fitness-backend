import { describe, expect, it } from 'vitest';

import { SOCIAL_EXPORT_AUDIT_RULES } from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_FOLLOW_REQUEST_DISPOSITION,
  SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-follow-request-disposition.js';

describe('Social follow-request export history policy', () => {
  it('exports current pending outgoing rows only and does not synthesize history', () => {
    expect(SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID).toBe(
      'resolved_follow_request_history_not_synthesized',
    );
    expect(SOCIAL_FOLLOW_REQUEST_DISPOSITION).toMatchObject({
      schemaVersion: 2,
      rowSelection: 'owner_is_actor_only',
      incomingRequestDisclosure: 'permanently_excluded',
      historySemantics: 'current_pending_rows_only',
      resolvedRequestHistory: 'not_synthesized',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_FOLLOW_REQUEST_DISPOSITION.excludedDataClasses).toContain(
      'resolved_or_removed_request_history',
    );
    expect(SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS).toEqual([
      'counterpart_identity_representation',
      'deterministic_bounds_and_snapshot_semantics',
    ]);
  });

  it('removes resolved-request history from the audit blocker list', () => {
    const requestRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_follow_requests',
    );

    expect(requestRule).toMatchObject({
      rowSelection: 'owner_is_actor_only',
      readiness: 'blocked_policy_decision',
      unresolvedDecisions: ['counterpart_identity_representation'],
    });
    expect(requestRule?.excludedDataClasses).toContain(
      'resolved_or_removed_request_history',
    );
  });
});
