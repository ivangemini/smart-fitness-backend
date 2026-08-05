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
  SOCIAL_EXPORT_RESOLVED_DECISIONS,
} from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_MANAGED_MEDIA_DECISION_ID,
  SOCIAL_MANAGED_MEDIA_DISPOSITION,
  SOCIAL_MANAGED_MEDIA_DISPOSITION_RULES,
  SOCIAL_MANAGED_MEDIA_GOVERNANCE_TABLES,
  SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED,
  SOCIAL_MANAGED_MEDIA_ROW_SCOPE,
  SOCIAL_MANAGED_MEDIA_SURFACE_ID,
} from '../src/privacy/data-access-export-social-media-disposition.js';
import {
  SOCIAL_NOTIFICATION_ALLOWED_DATA_CLASSES,
  SOCIAL_NOTIFICATION_DECISION_ID,
  SOCIAL_NOTIFICATION_DISPOSITION,
  SOCIAL_NOTIFICATION_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-notification-disposition.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS,
  SOCIAL_NOTIFICATION_SOURCE_ORDER,
  SOCIAL_NOTIFICATION_SOURCE_PLAN,
  SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID,
} from '../src/privacy/data-access-export-social-notification-source-plan.js';
import { SOCIAL_NOTIFICATION_TYPES } from '../src/schema/social-notifications.js';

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

  it('records the exact resolved Social decisions', () => {
    expect(SOCIAL_EXPORT_RESOLVED_DECISIONS).toEqual([
      SOCIAL_MANAGED_MEDIA_DECISION_ID,
      SOCIAL_NOTIFICATION_DECISION_ID,
      SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID,
    ]);
  });

  it('resolves Social managed media only as a separate notice-only surface', () => {
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).not.toContain(
      'managed_media_disposition',
    );
    expect(SOCIAL_MANAGED_MEDIA_SURFACE_ID).toBe('managed_media_metadata');
    expect(SOCIAL_MANAGED_MEDIA_DISPOSITION).toBe('notice_only');
    expect(SOCIAL_MANAGED_MEDIA_ROW_SCOPE).toBe('mixed_policy_review');
    expect(SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED).toBe(
      false,
    );

    expect(SOCIAL_MANAGED_MEDIA_DISPOSITION_RULES).toHaveLength(2);
    expect(
      SOCIAL_MANAGED_MEDIA_DISPOSITION_RULES.map((rule) => rule.binding),
    ).toEqual(['profile_avatar', 'workout_post_media']);

    for (const rule of SOCIAL_MANAGED_MEDIA_DISPOSITION_RULES) {
      expect(rule).toMatchObject({
        sourceProjectionAction: 'exclude',
        noticeSurfaceId: 'managed_media_metadata',
        disposition: 'notice_only',
        unavailableReferenceSemantics: 'export_owned_content_without_media',
      });
      expect(rule.excludedDataClasses).toContain('raw_media_url');
      expect(rule.excludedDataClasses).toContain('managed_media_asset_id');
      expect(rule.excludedDataClasses).toContain('private_object_keys');
      expect(rule.excludedDataClasses).toContain('moderation_and_ocr_signals');
    }
  });

  it('keeps managed-media references out of owned-content source rules', () => {
    const profileRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_profiles',
    );
    const postRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_workout_posts',
    );

    expect(profileRule?.excludedDataClasses).toEqual(
      expect.arrayContaining(['managed_media_asset_id', 'raw_avatar_url']),
    );
    expect(profileRule?.unresolvedDecisions).not.toContain(
      'managed_avatar_export_or_notice_disposition',
    );
    expect(postRule?.excludedDataClasses).toContain('managed_media_asset_id');
    expect(postRule?.unresolvedDecisions).not.toContain(
      'managed_post_media_export_or_notice_disposition',
    );
  });

  it('keeps every managed-media governance table notice-only and mixed-policy', () => {
    const managedMediaPolicies = DATA_ACCESS_EXPORT_TABLE_POLICIES.filter(
      (policy) => policy.surfaceId === SOCIAL_MANAGED_MEDIA_SURFACE_ID,
    );

    expect(managedMediaPolicies.map((policy) => policy.table).sort()).toEqual(
      [...SOCIAL_MANAGED_MEDIA_GOVERNANCE_TABLES].sort(),
    );
    for (const policy of managedMediaPolicies) {
      expect(policy.disposition).toBe(SOCIAL_MANAGED_MEDIA_DISPOSITION);
      expect(policy.rowScope).toBe(SOCIAL_MANAGED_MEDIA_ROW_SCOPE);
      expect(policy.excludedDataClasses).toEqual(
        expect.arrayContaining([
          'private_object_keys',
          'moderation_provider_payloads',
          'reviewer_security_metadata',
          'legal_hold_authorization_material',
        ]),
      );
    }
  });

  it('resolves notification representation by omitting actor and target data', () => {
    expect(SOCIAL_NOTIFICATION_DISPOSITION).toMatchObject({
      schemaVersion: 1,
      decisionId: 'notification_metadata_without_actor_or_target',
      table: 'social_notifications',
      rowSelection: 'owner_is_subject_only',
      actorRepresentation: 'omit',
      targetRepresentation: 'omit',
      actorLifecycleSemantics: 'no_export_effect',
      targetLifecycleSemantics: 'no_export_effect',
      receivedActivityDisclosure: 'blocked',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_NOTIFICATION_DISPOSITION.allowedNotificationTypes).toEqual(
      SOCIAL_NOTIFICATION_TYPES,
    );
    expect(SOCIAL_NOTIFICATION_DISPOSITION.allowedDataClasses).toEqual(
      SOCIAL_NOTIFICATION_ALLOWED_DATA_CLASSES,
    );
    expect(SOCIAL_NOTIFICATION_DISPOSITION.remainingBlockers).toEqual(
      SOCIAL_NOTIFICATION_REMAINING_BLOCKERS,
    );
  });

  it('defines deterministic fail-closed notification source semantics', () => {
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS).toBe(5_000);
    expect(SOCIAL_NOTIFICATION_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_NOTIFICATION_SOURCE_PLAN).toMatchObject({
      schemaVersion: 1,
      decisionId: 'notification_bounded_repeatable_read_source_plan',
      representationDecisionId:
        'notification_metadata_without_actor_or_target',
      table: 'social_notifications',
      ownerRequirement: 'active_authenticated_owner',
      rowSelection: 'owner_is_subject_only',
      transactionAccessMode: 'read_only',
      transactionIsolationLevel: 'repeatable_read',
      ordering: ['created_at_asc', 'internal_id_asc'],
      internalTieBreakFieldExported: false,
      maxRows: 5_000,
      overflowBehavior: 'fail_closed',
      paginationBehavior: 'no_silent_truncation',
      typeValidation: 'closed_registered_set',
      targetShapeValidation: 'closed_type_specific_shape',
      selfActorValidation: 'reject',
      receivedActivityDisclosure: 'blocked',
      sourceImplementationAllowed: false,
    });
  });

  it('keeps only notification disclosure unresolved for that table', () => {
    const notificationRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_notifications',
    );

    expect(notificationRule).toMatchObject({
      rowSelection: 'owner_is_subject_only',
      readiness: 'blocked_policy_decision',
      allowedDataClasses: ['notification_type', 'read_at', 'created_at'],
      unresolvedDecisions: ['incoming_notification_third_party_disclosure'],
    });
    expect(notificationRule?.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'actor_account_id',
        'post_internal_id',
        'comment_internal_id',
        'dedupe_key',
        'actor_display_representation',
        'target_display_representation',
      ]),
    );
    expect(notificationRule?.unresolvedDecisions).not.toContain(
      'notification_actor_representation',
    );
    expect(notificationRule?.unresolvedDecisions).not.toContain(
      'notification_target_representation',
    );
    expect(notificationRule?.unresolvedDecisions).not.toContain(
      'deleted_or_blocked_actor_semantics',
    );
    expect(notificationRule?.unresolvedDecisions).not.toContain(
      'notification_bounds_and_snapshot_semantics',
    );
    expect(SOCIAL_NOTIFICATION_REMAINING_BLOCKERS).toEqual([
      'third_party_received_activity_disclosure',
    ]);
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'third_party_received_activity_disclosure',
    );
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'deterministic_bounds_and_snapshot_semantics',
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
