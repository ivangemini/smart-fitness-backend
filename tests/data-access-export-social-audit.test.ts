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
  SOCIAL_BLOCK_COUNTERPART_DECISION_ID,
  SOCIAL_BLOCK_DISPOSITION,
  SOCIAL_BLOCK_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-block-disposition.js';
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
  SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID,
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

  it('omits outgoing block counterpart identity and never discloses incoming blocks', () => {
    const blockRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_blocks',
    );

    expect(SOCIAL_BLOCK_DISPOSITION).toMatchObject({
      schemaVersion: 1,
      decisionId: 'outgoing_block_counterpart_identity_omitted',
      table: 'social_blocks',
      rowSelection: 'owner_is_actor_only',
      outgoingBlockDisclosure: 'candidate_owner_authored_activity',
      incomingBlockDisclosure: 'permanently_excluded',
      counterpartRepresentation: 'omit',
      counterpartLifecycleSemantics: 'no_export_effect',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_BLOCK_REMAINING_BLOCKERS).toEqual([
      'deterministic_bounds_and_snapshot_semantics',
    ]);
    expect(blockRule).toMatchObject({
      rowSelection: 'owner_is_actor_only',
      readiness: 'blocked_policy_decision',
      allowedDataClasses: ['outgoing_block_created_at'],
      unresolvedDecisions: ['deterministic_bounds_and_snapshot_semantics'],
    });
    expect(blockRule?.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'incoming_block_relationship',
        'counterpart_identity',
        'counterpart_private_profile_fields',
      ]),
    );
  });

  it('keeps only own profile and own posts projection-ready', () => {
    const readyTables = SOCIAL_EXPORT_AUDIT_RULES.filter(
      (rule) => rule.readiness === 'bounded_projection_ready',
    ).map((rule) => rule.table);

    expect(readyTables.sort()).toEqual(
      ['social_profiles', 'social_workout_posts'].sort(),
    );
  });

  it('records all resolved Social decisions', () => {
    expect(SOCIAL_EXPORT_RESOLVED_DECISIONS).toEqual([
      SOCIAL_MANAGED_MEDIA_DECISION_ID,
      SOCIAL_NOTIFICATION_DECISION_ID,
      SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID,
      SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID,
      SOCIAL_BLOCK_COUNTERPART_DECISION_ID,
    ]);
  });

  it('keeps managed media separate, notice-only and non-implementable', () => {
    expect(SOCIAL_MANAGED_MEDIA_SURFACE_ID).toBe('managed_media_metadata');
    expect(SOCIAL_MANAGED_MEDIA_DISPOSITION).toBe('notice_only');
    expect(SOCIAL_MANAGED_MEDIA_ROW_SCOPE).toBe('mixed_policy_review');
    expect(SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED).toBe(
      false,
    );
    expect(SOCIAL_MANAGED_MEDIA_DISPOSITION_RULES).toHaveLength(2);

    const managedMediaPolicies = DATA_ACCESS_EXPORT_TABLE_POLICIES.filter(
      (policy) => policy.surfaceId === SOCIAL_MANAGED_MEDIA_SURFACE_ID,
    );
    expect(managedMediaPolicies.map((policy) => policy.table).sort()).toEqual(
      [...SOCIAL_MANAGED_MEDIA_GOVERNANCE_TABLES].sort(),
    );
  });

  it('permanently excludes received notification metadata', () => {
    expect(SOCIAL_NOTIFICATION_DISPOSITION).toMatchObject({
      schemaVersion: 2,
      decisionId: 'notification_metadata_without_actor_or_target',
      disclosureDecisionId:
        'received_notification_metadata_permanently_excluded',
      table: 'social_notifications',
      rowSelection: 'owner_is_subject_only',
      actorRepresentation: 'omit',
      targetRepresentation: 'omit',
      receivedActivityDisclosure: 'permanently_excluded',
      exclusionRationale:
        'received_third_party_activity_is_not_owner_authored_export_data',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_NOTIFICATION_DISPOSITION.allowedNotificationTypes).toEqual(
      SOCIAL_NOTIFICATION_TYPES,
    );
    expect(SOCIAL_NOTIFICATION_DISPOSITION.allowedDataClasses).toEqual(
      SOCIAL_NOTIFICATION_ALLOWED_DATA_CLASSES,
    );
    expect(SOCIAL_NOTIFICATION_REMAINING_BLOCKERS).toEqual([]);
  });

  it('retains the bounded source plan only as a non-implementable specification', () => {
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS).toBe(5_000);
    expect(SOCIAL_NOTIFICATION_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_NOTIFICATION_SOURCE_PLAN).toMatchObject({
      schemaVersion: 2,
      disclosureDecisionId:
        'received_notification_metadata_permanently_excluded',
      ownerRequirement: 'active_authenticated_owner',
      rowSelection: 'owner_is_subject_only',
      transactionAccessMode: 'read_only',
      transactionIsolationLevel: 'repeatable_read',
      maxRows: 5_000,
      overflowBehavior: 'fail_closed',
      paginationBehavior: 'no_silent_truncation',
      receivedActivityDisclosure: 'permanently_excluded',
      planStatus: 'retained_non_implementable_specification',
      sourceImplementationAllowed: false,
    });
  });

  it('marks social_notifications permanently excluded with no unresolved decision', () => {
    const notificationRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_notifications',
    );

    expect(notificationRule).toMatchObject({
      rowSelection: 'owner_is_subject_only',
      readiness: 'permanently_excluded',
      allowedDataClasses: [],
      unresolvedDecisions: [],
    });
    expect(notificationRule?.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'notification_type',
        'read_at',
        'created_at',
        'actor_account_id',
        'post_internal_id',
        'comment_internal_id',
        'dedupe_key',
        'received_third_party_activity',
      ]),
    );
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).not.toContain(
      'third_party_received_activity_disclosure',
    );
  });

  it('keeps the complete Social projection globally blocked', () => {
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'counterpart_identity_representation',
    );
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'deleted_or_inaccessible_target_semantics',
    );
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toContain(
      'deterministic_bounds_and_snapshot_semantics',
    );
    expect(SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED).toBe(false);
  });
});
