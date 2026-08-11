import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  type DataAccessExportTablePolicy,
} from '../src/privacy/data-access-export-preparation.js';
import { SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID } from '../src/privacy/data-access-export-social-activity-source-plan.js';
import {
  SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID,
  SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
} from '../src/privacy/data-access-export-social-activity-target-disposition.js';
import {
  SOCIAL_EXPORT_AUDIT_RULES,
  SOCIAL_EXPORT_CANDIDATE_TABLES,
  SOCIAL_EXPORT_GLOBAL_BLOCKERS,
  SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED,
  SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_DECISION_ID,
  SOCIAL_EXPORT_RESOLVED_DECISIONS,
} from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_BLOCK_COUNTERPART_DECISION_ID,
  SOCIAL_BLOCK_DISPOSITION,
  SOCIAL_BLOCK_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-block-disposition.js';
import {
  DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS,
  SOCIAL_BLOCK_SOURCE_ORDER,
  SOCIAL_BLOCK_SOURCE_PLAN,
  SOCIAL_BLOCK_SOURCE_PLAN_DECISION_ID,
} from '../src/privacy/data-access-export-social-block-source-plan.js';
import {
  SOCIAL_FOLLOW_COUNTERPART_DECISION_ID,
  SOCIAL_FOLLOW_DISPOSITION,
  SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID,
  SOCIAL_FOLLOW_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-follow-disposition.js';
import {
  SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_DISPOSITION,
  SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS,
} from '../src/privacy/data-access-export-social-follow-request-disposition.js';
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
import { SOCIAL_POST_DELETED_HISTORY_DECISION_ID } from '../src/privacy/data-access-export-social-post-disposition.js';
import { SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID } from '../src/privacy/data-access-export-social-relationship-source-plan.js';
import { DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_LIKES } from '../src/repositories/data-access-export-social-complete-records.js';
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

  it('bounds outgoing follow relationships without counterpart identity', () => {
    const followRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_follows',
    );

    expect(SOCIAL_FOLLOW_DISPOSITION).toMatchObject({
      schemaVersion: 2,
      decisionId: 'incoming_follow_relationships_permanently_excluded',
      counterpartDecisionId: 'outgoing_follow_counterpart_identity_omitted',
      rowSelection: 'owner_is_actor_only',
      outgoingRelationshipDisclosure: 'candidate_owner_authored_activity',
      incomingRelationshipDisclosure: 'permanently_excluded',
      counterpartRepresentation: 'omit',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_FOLLOW_REMAINING_BLOCKERS).toEqual([
      'deterministic_bounds_and_snapshot_semantics',
    ]);
    expect(followRule).toMatchObject({
      rowSelection: 'owner_is_actor_only',
      readiness: 'bounded_projection_ready',
      allowedDataClasses: ['relationship_direction', 'created_at'],
      unresolvedDecisions: [],
    });
    expect(followRule?.excludedDataClasses).toEqual(
      expect.arrayContaining(['incoming_relationship', 'counterpart_identity']),
    );
  });

  it('bounds current outgoing follow requests without counterpart identity', () => {
    const requestRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_follow_requests',
    );

    expect(SOCIAL_FOLLOW_REQUEST_DISPOSITION).toMatchObject({
      schemaVersion: 3,
      decisionId: 'incoming_follow_requests_permanently_excluded',
      counterpartDecisionId:
        'outgoing_follow_request_counterpart_identity_omitted',
      rowSelection: 'owner_is_actor_only',
      outgoingRequestDisclosure: 'candidate_owner_authored_activity',
      incomingRequestDisclosure: 'permanently_excluded',
      counterpartRepresentation: 'omit',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_FOLLOW_REQUEST_REMAINING_BLOCKERS).toEqual([
      'deterministic_bounds_and_snapshot_semantics',
    ]);
    expect(requestRule).toMatchObject({
      rowSelection: 'owner_is_actor_only',
      readiness: 'bounded_projection_ready',
      allowedDataClasses: [
        'relationship_direction',
        'created_at',
        'updated_at',
      ],
      unresolvedDecisions: [],
    });
    expect(requestRule?.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'incoming_request',
        'resolved_or_removed_request_history',
        'counterpart_identity',
      ]),
    );
  });

  it('bounds outgoing blocks while omitting counterpart identity', () => {
    const blockRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_blocks',
    );

    expect(SOCIAL_BLOCK_DISPOSITION).toMatchObject({
      decisionId: 'outgoing_block_counterpart_identity_omitted',
      rowSelection: 'owner_is_actor_only',
      incomingBlockDisclosure: 'permanently_excluded',
      counterpartRepresentation: 'omit',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_BLOCK_REMAINING_BLOCKERS).toEqual([]);
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_BLOCKS).toBe(5_000);
    expect(SOCIAL_BLOCK_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_BLOCK_SOURCE_PLAN).toMatchObject({
      decisionId: 'outgoing_blocks_bounded_repeatable_read_source_plan',
      ownerRequirement: 'active_authenticated_owner',
      rowSelection: 'owner_is_actor_only',
      transactionAccessMode: 'read_only',
      transactionIsolationLevel: 'repeatable_read',
      maxRows: 5_000,
      overflowBehavior: 'fail_closed',
      paginationBehavior: 'no_silent_truncation',
      incomingBlockDisclosure: 'permanently_excluded',
      counterpartRepresentation: 'omit',
      sourceImplementationAllowed: false,
    });
    expect(blockRule).toMatchObject({
      readiness: 'bounded_projection_ready',
      allowedDataClasses: ['outgoing_block_created_at'],
      unresolvedDecisions: [],
    });
    expect(blockRule?.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'incoming_block_relationship',
        'counterpart_identity',
        'counterpart_private_profile_fields',
      ]),
    );
  });

  it('bounds requester Story Likes without target or liker identity', () => {
    const likeRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_story_likes',
    );

    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_STORY_LIKES).toBe(5_000);
    expect(likeRule).toMatchObject({
      rowSelection: 'owner_is_actor_only',
      readiness: 'bounded_projection_ready',
      allowedDataClasses: ['created_at'],
      unresolvedDecisions: [],
    });
    expect(likeRule?.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'account_ownership_id',
        'target_story_internal_id',
        'target_story_representation',
        'target_author_representation',
        'target_author_private_profile_fields',
        'likes_by_other_users',
        'activity_on_deleted_expired_blocked_or_inaccessible_target',
      ]),
    );
  });

  it('marks owner-authored activity bounded at contract level', () => {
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
  });

  it('records all resolved Social decisions', () => {
    expect(SOCIAL_EXPORT_RESOLVED_DECISIONS).toEqual([
      SOCIAL_MANAGED_MEDIA_DECISION_ID,
      SOCIAL_NOTIFICATION_DECISION_ID,
      SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID,
      SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID,
      SOCIAL_BLOCK_COUNTERPART_DECISION_ID,
      SOCIAL_BLOCK_SOURCE_PLAN_DECISION_ID,
      SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID,
      SOCIAL_FOLLOW_COUNTERPART_DECISION_ID,
      SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID,
      SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID,
      SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID,
      SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID,
      SOCIAL_POST_DELETED_HISTORY_DECISION_ID,
      SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
      SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID,
      SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID,
      SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_DECISION_ID,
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
      disclosureDecisionId:
        'received_notification_metadata_permanently_excluded',
      receivedActivityDisclosure: 'permanently_excluded',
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

  it('retains the notification plan only as a non-implementable specification', () => {
    expect(DATA_ACCESS_EXPORT_MAX_SOCIAL_NOTIFICATIONS).toBe(5_000);
    expect(SOCIAL_NOTIFICATION_SOURCE_ORDER).toEqual([
      'created_at_asc',
      'internal_id_asc',
    ]);
    expect(SOCIAL_NOTIFICATION_SOURCE_PLAN).toMatchObject({
      schemaVersion: 2,
      transactionIsolationLevel: 'repeatable_read',
      maxRows: 5_000,
      receivedActivityDisclosure: 'permanently_excluded',
      planStatus: 'retained_non_implementable_specification',
      sourceImplementationAllowed: false,
    });
  });

  it('allows the reviewed complete Social projection implementation only', () => {
    expect(SOCIAL_EXPORT_GLOBAL_BLOCKERS).toEqual([]);
    expect(SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_DECISION_ID).toBe(
      'complete_social_projection_implemented_with_postgresql_evidence',
    );
    expect(SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED).toBe(true);
    expect(SOCIAL_NOTIFICATION_DISPOSITION.sourceImplementationAllowed).toBe(
      false,
    );
    expect(SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED).toBe(
      false,
    );
  });
});
