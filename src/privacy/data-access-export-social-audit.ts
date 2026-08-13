import { SOCIAL_ACTIVITY_SOURCE_PLAN_DECISION_ID } from './data-access-export-social-activity-source-plan.js';
import {
  SOCIAL_ACTIVITY_TARGET_LIFECYCLE_DECISION_ID,
  SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID,
} from './data-access-export-social-activity-target-disposition.js';
import { SOCIAL_BLOCK_COUNTERPART_DECISION_ID } from './data-access-export-social-block-disposition.js';
import { SOCIAL_BLOCK_SOURCE_PLAN_DECISION_ID } from './data-access-export-social-block-source-plan.js';
import {
  SOCIAL_FOLLOW_COUNTERPART_DECISION_ID,
  SOCIAL_FOLLOW_INCOMING_DISCLOSURE_DECISION_ID,
} from './data-access-export-social-follow-disposition.js';
import {
  SOCIAL_FOLLOW_REQUEST_COUNTERPART_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_HISTORY_DECISION_ID,
  SOCIAL_FOLLOW_REQUEST_INCOMING_DISCLOSURE_DECISION_ID,
} from './data-access-export-social-follow-request-disposition.js';
import { SOCIAL_MANAGED_MEDIA_DECISION_ID } from './data-access-export-social-media-disposition.js';
import {
  SOCIAL_NOTIFICATION_DECISION_ID,
  SOCIAL_NOTIFICATION_DISCLOSURE_DECISION_ID,
} from './data-access-export-social-notification-disposition.js';
import { SOCIAL_NOTIFICATION_SOURCE_PLAN_DECISION_ID } from './data-access-export-social-notification-source-plan.js';
import { SOCIAL_POST_DELETED_HISTORY_DECISION_ID } from './data-access-export-social-post-disposition.js';
import { SOCIAL_RELATIONSHIP_SOURCE_PLAN_DECISION_ID } from './data-access-export-social-relationship-source-plan.js';

export const SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_DECISION_ID =
  'complete_social_projection_implemented_with_postgresql_evidence' as const;

export const SOCIAL_EXPORT_CANDIDATE_TABLES = [
  'social_profiles',
  'social_follows',
  'social_follow_requests',
  'social_blocks',
  'social_stories',
  'social_story_views',
  'social_story_likes',
  'social_story_reactions',
  'social_story_close_friends',
  'social_story_replies',
  'social_story_highlights',
  'social_story_highlight_items',
  'social_story_push_preferences',
  'social_workout_posts',
  'social_workout_reactions',
  'social_workout_comments',
  'social_notifications',
] as const;

export type SocialExportCandidateTable =
  (typeof SOCIAL_EXPORT_CANDIDATE_TABLES)[number];

export type SocialExportRowSelection =
  | 'own_row_only'
  | 'owner_is_actor_only'
  | 'owner_is_subject_only'
  | 'owner_is_actor_or_subject';

export type SocialExportReadiness =
  | 'bounded_projection_ready'
  | 'blocked_policy_decision'
  | 'blocked_source_plan'
  | 'permanently_excluded';

export type SocialExportAuditRule = {
  table: SocialExportCandidateTable;
  rowSelection: SocialExportRowSelection;
  readiness: SocialExportReadiness;
  allowedDataClasses: readonly string[];
  excludedDataClasses: readonly string[];
  unresolvedDecisions: readonly string[];
};

const rule = (value: SocialExportAuditRule): SocialExportAuditRule => value;

export const SOCIAL_EXPORT_AUDIT_RULES: readonly SocialExportAuditRule[] = [
  rule({
    table: 'social_profiles',
    rowSelection: 'own_row_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: [
      'username',
      'display_name',
      'bio',
      'visibility',
      'created_at',
      'updated_at',
    ],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'managed_media_asset_id',
      'raw_avatar_url',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_follows',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['relationship_direction', 'created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_ids',
      'incoming_relationship',
      'counterpart_identity',
      'counterpart_private_profile_fields',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_follow_requests',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['relationship_direction', 'created_at', 'updated_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_ids',
      'incoming_request',
      'resolved_or_removed_request_history',
      'counterpart_identity',
      'counterpart_private_profile_fields',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_blocks',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['outgoing_block_created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_ids',
      'incoming_block_relationship',
      'counterpart_identity',
      'counterpart_private_profile_fields',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_stories',
    rowSelection: 'own_row_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: [
      'caption',
      'overlay_text',
      'overlay_placement',
      'audience',
      'created_at',
      'expires_at',
      'archived_at',
    ],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'managed_media_asset_id',
      'idempotency_key',
      'deleted_row_internal_state',
      'deleted_story_metadata',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_views',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['viewed_at'],
    excludedDataClasses: [
      'account_ownership_id',
      'target_story_internal_id',
      'target_story_representation',
      'target_author_representation',
      'target_author_private_profile_fields',
      'views_by_other_users',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_likes',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'target_story_internal_id',
      'target_story_representation',
      'target_author_representation',
      'target_author_private_profile_fields',
      'likes_by_other_users',
      'activity_on_deleted_expired_blocked_or_inaccessible_target',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_reactions',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['reaction_type', 'created_at', 'updated_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'target_story_internal_id',
      'target_story_representation',
      'target_author_representation',
      'target_author_private_profile_fields',
      'reactions_by_other_users',
      'activity_on_deleted_expired_blocked_or_inaccessible_target',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_close_friends',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['created_at'],
    excludedDataClasses: [
      'account_ownership_id',
      'member_account_id',
      'member_identity',
      'member_private_profile_fields',
      'close_friend_memberships_owned_by_other_users',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_replies',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['reply_body', 'created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'idempotency_key',
      'target_story_internal_id',
      'target_story_representation',
      'target_author_representation',
      'target_author_private_profile_fields',
      'replies_authored_by_other_users',
      'deleted_row_internal_state',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_highlights',
    rowSelection: 'own_row_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['highlight_title', 'created_at', 'updated_at'],
    excludedDataClasses: ['internal_primary_key', 'account_ownership_id'],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_highlight_items',
    rowSelection: 'own_row_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['position', 'added_at'],
    excludedDataClasses: [
      'highlight_internal_id',
      'story_internal_id',
      'highlight_representation',
      'story_representation',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_story_push_preferences',
    rowSelection: 'own_row_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: [
      'interaction_push_enabled',
      'effective_enabled_constant_false',
      'updated_at',
    ],
    excludedDataClasses: [
      'account_ownership_id',
      'push_token',
      'provider_identity',
      'delivery_metadata',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_workout_posts',
    rowSelection: 'own_row_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['strict_workout_snapshot', 'caption', 'created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'source_workout_session_id',
      'source_workout_revision',
      'idempotency_key',
      'managed_media_asset_id',
      'deleted_row_internal_state',
      'deleted_post_snapshot',
      'deleted_post_caption',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_workout_reactions',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'target_post_internal_id',
      'target_post_representation',
      'target_author_representation',
      'target_author_private_profile_fields',
      'activity_on_deleted_or_inaccessible_target',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_workout_comments',
    rowSelection: 'owner_is_actor_only',
    readiness: 'bounded_projection_ready',
    allowedDataClasses: ['comment_body', 'created_at'],
    excludedDataClasses: [
      'internal_primary_key',
      'account_ownership_id',
      'idempotency_key',
      'target_post_internal_id',
      'target_post_representation',
      'target_author_representation',
      'target_author_private_profile_fields',
      'comments_authored_by_other_users',
      'activity_on_deleted_or_inaccessible_target',
    ],
    unresolvedDecisions: [],
  }),
  rule({
    table: 'social_notifications',
    rowSelection: 'owner_is_subject_only',
    readiness: 'permanently_excluded',
    allowedDataClasses: [],
    excludedDataClasses: [
      'notification_type',
      'read_at',
      'created_at',
      'internal_primary_key',
      'recipient_account_id',
      'actor_account_id',
      'post_internal_id',
      'comment_internal_id',
      'story_internal_id',
      'dedupe_key',
      'actor_private_profile_fields',
      'actor_display_representation',
      'target_display_representation',
      'internal_delivery_metadata',
      'received_third_party_activity',
    ],
    unresolvedDecisions: [],
  }),
];

export const SOCIAL_EXPORT_RESOLVED_DECISIONS = [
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
] as const;

export const SOCIAL_EXPORT_GLOBAL_BLOCKERS = [] as const;

export const SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = true as const;
