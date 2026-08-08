import { describe, expect, it } from 'vitest';

import { SOCIAL_EXPORT_AUDIT_RULES } from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_FOLLOW_COUNTERPART_DECISION_ID,
  SOCIAL_FOLLOW_DISPOSITION,
  SOCIAL_FOLLOW_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-follow-disposition.js';
import {
  SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_DISPOSITION,
  SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-follow-request-disposition.js';

describe('Social relationship counterpart export policy', () => {
  it('omits counterpart identity for outgoing follows', () => {
    expect(SOCIAL_FOLLOW_COUNTERPART_DECISION_ID).toBe(
      'outgoing_follow_counterpart_identity_omitted',
    );
    expect(SOCIAL_FOLLOW_DISPOSITION).toMatchObject({
      schemaVersion: 2,
      rowSelection: 'owner_is_actor_only',
      incomingRelationshipDisclosure: 'permanently_excluded',
      counterpartRepresentation: 'omit',
      counterpartLifecycleSemantics: 'no_export_effect',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_FOLLOW_REMAINING_BLOCKERS).toEqual([
      'deterministic_bounds_and_snapshot_semantics',
    ]);
    expect(SOCIAL_FOLLOW_DISPOSITION.excludedDataClasses).toContain(
      'counterpart_identity',
    );
  });

  it('omits counterpart identity for outgoing follow requests', () => {
    expect(SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID).toBe(
      'outgoing_follow_request_counterpart_identity_omitted',
    );
    expect(SOCIAL_FOLLOW_REQUEST_DISPOSITION).toMatchObject({
      schemaVersion: 3,
      rowSelection: 'owner_is_actor_only',
      incomingRequestDisclosure: 'permanently_excluded',
      historySemantics: 'current_pending_rows_only',
      counterpartRepresentation: 'omit',
      counterpartLifecycleSemantics: 'no_export_effect',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS).toEqual([
      'deterministic_bounds_and_snapshot_semantics',
    ]);
    expect(SOCIAL_FOLLOW_REQUEST_DISPOSITION.excludedDataClasses).toContain(
      'counterpart_identity',
    );
  });

  it('keeps both relationship tables policy-resolved after source planning', () => {
    for (const table of ['social_follows', 'social_follow_requests'] as const) {
      const auditRule = SOCIAL_EXPORT_AUDIT_RULES.find(
        (rule) => rule.table === table,
      );
      expect(auditRule).toMatchObject({
        readiness: 'bounded_projection_ready',
        unresolvedDecisions: [],
      });
      expect(auditRule?.excludedDataClasses).toContain('counterpart_identity');
    }
  });
});
