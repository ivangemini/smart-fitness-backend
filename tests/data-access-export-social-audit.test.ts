import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  type DataAccessExportTablePolicy,
} from '../src/privacy/data-access-export-preparation.js';
import {
  SOCIAL_EXPORT_AUDIT_RULES,
  SOCIAL_EXPORT_CANDIDATE_TABLES,
  SOCIAL_EXPORT_GLOBAL_BLOCKERS,
  SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED,
} from '../src/privacy/data-access-export-social-audit.js';

const socialCandidatePolicies = (): readonly DataAccessExportTablePolicy[] =>
  DATA_ACCESS_EXPORT_TABLE_POLICIES.filter(
    (policy) =>
      policy.surfaceId === 'social_relationships_and_account_activity' &&
      policy.disposition === 'candidate_export',
  );

describe('data access export Social audit contract', () => {
  it('covers every registered Social candidate table exactly once', () => {
    const registeredTables = socialCandidatePolicies()
      .map((policy) => policy.table)
      .sort();
    const auditedTables = SOCIAL_EXPORT_AUDIT_RULES.map(
      (rule) => rule.table,
    ).sort();

    expect(new Set(auditedTables).size).toBe(auditedTables.length);
    expect(auditedTables).toEqual([...SOCIAL_EXPORT_CANDIDATE_TABLES].sort());
    expect(auditedTables).toEqual(registeredTables);
  });

  it('never permits disclosure of incoming block relationships', () => {
    const blockRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_blocks',
    );

    expect(blockRule).toMatchObject({
      rowSelection: 'owner_is_actor_only',
      readiness: 'blocked_policy_decision',
    });
    expect(blockRule?.excludedDataClasses).toContain(
      'incoming_block_relationship',
    );
  });

  it('keeps every third-party or counterpart-bearing source blocked', () => {
    const mixedTables = [
      'social_follows',
      'social_follow_requests',
      'social_blocks',
      'social_workout_reactions',
      'social_workout_comments',
      'social_notifications',
    ] as const;

    for (const table of mixedTables) {
      const rule = SOCIAL_EXPORT_AUDIT_RULES.find(
        (candidate) => candidate.table === table,
      );
      expect(rule?.readiness).toBe('blocked_policy_decision');
      expect(rule?.unresolvedDecisions.length).toBeGreaterThan(0);
    }
  });

  it('allows only bounded own-profile and own-post source planning', () => {
    const readyTables = SOCIAL_EXPORT_AUDIT_RULES.filter(
      (rule) => rule.readiness === 'bounded_projection_ready',
    ).map((rule) => rule.table);

    expect(readyTables.sort()).toEqual(
      ['social_profiles', 'social_workout_posts'].sort(),
    );
  });

  it('keeps projection implementation globally blocked', () => {
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'counterpart_identity_representation',
    );
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'third_party_received_activity_disclosure',
    );
    expect(SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED).toBe(false);
  });
});
