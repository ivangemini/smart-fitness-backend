import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type * as Content from '../modules/content-moderation/contracts.js';
import type * as Media from '../modules/media-moderation/contracts.js';
import type * as Social from '../modules/social-media/contracts.js';
import type * as Upload from '../modules/social-media/upload-contracts.js';
import { createUuid } from './common.js';
import { users } from './users.js';

export const socialMediaAssets = pgTable(
  'social_media_assets',
  {
    id: uuid('id').primaryKey().$defaultFn(createUuid),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assetType: varchar('asset_type', { length: 32 })
      .$type<Social.SocialMediaAssetType>()
      .notNull(),
    state: varchar('state', { length: 32 })
      .$type<Social.SocialMediaState>()
      .notNull()
      .default('upload_pending'),
    lifecycleVersion: integer('lifecycle_version').notNull().default(1),
    stateVersion: integer('state_version').notNull().default(1),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    stateReasonCode: varchar('state_reason_code', {
      length: 64,
    }).$type<Social.SocialMediaStateReasonCode | null>(),
    quarantineObjectKey: varchar('quarantine_object_key', { length: 512 }),
    uploadExpiresAt: timestamp('upload_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    declaredMediaType: varchar('declared_media_type', {
      length: 32,
    }).$type<Upload.SocialMediaUploadType | null>(),
    declaredByteSize: integer('declared_byte_size'),
    uploadAttemptCount: integer('upload_attempt_count').notNull().default(0),
    validationVersion: integer('validation_version'),
    validatedMediaType: varchar('validated_media_type', {
      length: 32,
    }).$type<Upload.SocialMediaUploadType | null>(),
    validatedByteSize: integer('validated_byte_size'),
    sourceWidth: integer('source_width'),
    sourceHeight: integer('source_height'),
    sourcePixelCount: bigint('source_pixel_count', { mode: 'number' }),
    sourceSha256: varchar('source_sha256', { length: 64 }),
    normalizationVersion: integer('normalization_version'),
    normalizedMasterObjectKey: varchar('normalized_master_object_key', {
      length: 512,
    }),
    normalizedMediaType: varchar('normalized_media_type', { length: 32 }),
    normalizedByteSize: integer('normalized_byte_size'),
    normalizedWidth: integer('normalized_width'),
    normalizedHeight: integer('normalized_height'),
    normalizedPixelCount: bigint('normalized_pixel_count', { mode: 'number' }),
    normalizedSha256: varchar('normalized_sha256', { length: 64 }),
    mediaModerationSchemaVersion: integer('media_moderation_schema_version'),
    mediaModerationPolicyVersion: varchar('media_moderation_policy_version', {
      length: 64,
    }),
    mediaClassifierParserVersion: integer('media_classifier_parser_version'),
    mediaOcrParserVersion: integer('media_ocr_parser_version'),
    mediaClassifierProviderIdentifier: varchar(
      'media_classifier_provider_identifier',
      { length: 80 },
    ),
    mediaClassifierModelIdentifier: varchar(
      'media_classifier_model_identifier',
      { length: 160 },
    ),
    mediaOcrProviderIdentifier: varchar('media_ocr_provider_identifier', {
      length: 80,
    }),
    mediaOcrModelIdentifier: varchar('media_ocr_model_identifier', {
      length: 160,
    }),
    mediaClassifierSignals: jsonb('media_classifier_signals')
      .$type<Media.MediaModerationCategorySignal[]>()
      .notNull()
      .default([]),
    mediaFitnessContexts: jsonb('media_fitness_contexts')
      .$type<Media.MediaFitnessContext[]>()
      .notNull()
      .default([]),
    mediaRiskContexts: jsonb('media_risk_contexts')
      .$type<Media.MediaRiskContext[]>()
      .notNull()
      .default([]),
    ocrTextHash: varchar('ocr_text_hash', { length: 64 }),
    ocrTextLength: integer('ocr_text_length'),
    ocrModerationDecision: varchar('ocr_moderation_decision', {
      length: 32,
    }).$type<Content.ModerationDecision | null>(),
    ocrModerationReasonCodes: jsonb('ocr_moderation_reason_codes')
      .$type<Content.ModerationReasonCode[]>()
      .notNull()
      .default([]),
    mediaModerationDecision: varchar('media_moderation_decision', {
      length: 32,
    }).$type<Media.MediaModerationDecision | null>(),
    mediaModerationReasonCodes: jsonb('media_moderation_reason_codes')
      .$type<Media.MediaModerationReasonCode[]>()
      .notNull()
      .default([]),
    mediaModerationFailureCode: varchar('media_moderation_failure_code', {
      length: 64,
    }).$type<Media.MediaModerationFailureCode | null>(),
    mediaModerationAttempts: integer('media_moderation_attempts'),
    mediaModerationLatencyMs: integer('media_moderation_latency_ms'),
    manualReviewDecision: varchar('manual_review_decision', {
      length: 32,
    }).$type<'allow' | 'reject' | null>(),
    manualReviewedAt: timestamp('manual_reviewed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    appealPendingAt: timestamp('appeal_pending_at', {
      withTimezone: true,
      mode: 'date',
    }),
    processingToken: uuid('processing_token'),
    processingLeaseExpiresAt: timestamp('processing_lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    publicDescriptor: jsonb(
      'public_descriptor',
    ).$type<Social.SocialMediaPublicDescriptor | null>(),
    deliveryVersion: integer('delivery_version'),
    deliveryStartedAt: timestamp('delivery_started_at', {
      withTimezone: true,
      mode: 'date',
    }),
    deliveryGeneratedAt: timestamp('delivery_generated_at', {
      withTimezone: true,
      mode: 'date',
    }),
    originCleanupAt: timestamp('origin_cleanup_at', {
      withTimezone: true,
      mode: 'date',
    }),
    deliveryCleanupAt: timestamp('delivery_cleanup_at', {
      withTimezone: true,
      mode: 'date',
    }),
    retentionUntil: timestamp('retention_until', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    lastTransitionAt: timestamp('last_transition_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    quarantinedAt: timestamp('quarantined_at', {
      withTimezone: true,
      mode: 'date',
    }),
    normalizedAt: timestamp('normalized_at', {
      withTimezone: true,
      mode: 'date',
    }),
    moderatedAt: timestamp('moderated_at', {
      withTimezone: true,
      mode: 'date',
    }),
    processingStartedAt: timestamp('processing_started_at', {
      withTimezone: true,
      mode: 'date',
    }),
    reviewRequiredAt: timestamp('review_required_at', {
      withTimezone: true,
      mode: 'date',
    }),
    approvedAt: timestamp('approved_at', {
      withTimezone: true,
      mode: 'date',
    }),
    rejectedAt: timestamp('rejected_at', {
      withTimezone: true,
      mode: 'date',
    }),
    failedAt: timestamp('failed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    deletedAt: timestamp('deleted_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('social_media_assets_owner_idempotency_unique').on(
      table.userId,
      table.idempotencyKey,
    ),
    index('social_media_assets_owner_state_updated_idx').on(
      table.userId,
      table.state,
      table.updatedAt,
      table.id,
    ),
    index('social_media_assets_upload_expiry_idx').on(
      table.state,
      table.uploadExpiresAt,
      table.id,
    ),
    index('social_media_assets_moderation_candidate_idx').on(
      table.state,
      table.mediaModerationDecision,
      table.quarantinedAt,
      table.id,
    ),
    index('social_media_assets_processing_lease_idx').on(
      table.state,
      table.processingLeaseExpiresAt,
      table.id,
    ),
    index('social_media_assets_retention_idx').on(
      table.state,
      table.retentionUntil,
      table.id,
    ),
    check(
      'social_media_assets_type_check',
      sql`${table.assetType} in ('avatar', 'workout_post_image', 'story_image')`,
    ),
    check(
      'social_media_assets_state_check',
      sql`${table.state} in ('upload_pending', 'quarantined', 'processing', 'review_required', 'approved', 'rejected', 'failed', 'deleted')`,
    ),
    check(
      'social_media_assets_version_check',
      sql`${table.lifecycleVersion} = 1 and ${table.stateVersion} >= 1`,
    ),
    check(
      'social_media_assets_idempotency_check',
      sql`char_length(${table.idempotencyKey}) between 16 and 128`,
    ),
    check(
      'social_media_assets_request_hash_check',
      sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'social_media_assets_upload_metadata_check',
      sql`(
        ${table.quarantineObjectKey} is null
        and ${table.uploadExpiresAt} is null
        and ${table.declaredMediaType} is null
        and ${table.declaredByteSize} is null
      ) or (
        ${table.quarantineObjectKey} is not null
        and ${table.uploadExpiresAt} is not null
        and ${table.declaredMediaType} in ('image/jpeg', 'image/png', 'image/heic', 'image/heif')
        and ${table.declaredByteSize} between 1 and 15728640
        and ${table.quarantineObjectKey} like 'private/quarantine/v1/%'
      )`,
    ),
    check(
      'social_media_assets_upload_attempt_check',
      sql`${table.uploadAttemptCount} between 0 and 20`,
    ),
    check(
      'social_media_assets_validation_metadata_check',
      sql`(
        ${table.validationVersion} is null
        and ${table.validatedMediaType} is null
        and ${table.validatedByteSize} is null
        and ${table.sourceWidth} is null
        and ${table.sourceHeight} is null
        and ${table.sourcePixelCount} is null
        and ${table.sourceSha256} is null
      ) or (
        ${table.validationVersion} = 1
        and ${table.validatedMediaType} in ('image/jpeg', 'image/png', 'image/heic', 'image/heif')
        and ${table.validatedByteSize} between 1 and 15728640
        and ${table.sourceWidth} between 1 and 12000
        and ${table.sourceHeight} between 1 and 12000
        and ${table.sourcePixelCount} = ${table.sourceWidth}::bigint * ${table.sourceHeight}::bigint
        and ${table.sourcePixelCount} between 1 and 40000000
        and ${table.sourceSha256} ~ '^[0-9a-f]{64}$'
      )`,
    ),
    check(
      'social_media_assets_normalization_metadata_check',
      sql`(
        ${table.normalizationVersion} is null
        and ${table.normalizedMasterObjectKey} is null
        and ${table.normalizedMediaType} is null
        and ${table.normalizedByteSize} is null
        and ${table.normalizedWidth} is null
        and ${table.normalizedHeight} is null
        and ${table.normalizedPixelCount} is null
        and ${table.normalizedSha256} is null
        and ${table.normalizedAt} is null
      ) or (
        ${table.normalizationVersion} = 1
        and ${table.normalizedMasterObjectKey} like 'private/moderation/v1/%'
        and ${table.normalizedMediaType} = 'image/jpeg'
        and ${table.normalizedByteSize} between 1 and 8388608
        and ${table.normalizedWidth} between 1 and 2048
        and ${table.normalizedHeight} between 1 and 2048
        and ${table.normalizedPixelCount} = ${table.normalizedWidth}::bigint * ${table.normalizedHeight}::bigint
        and ${table.normalizedPixelCount} between 1 and 4194304
        and ${table.normalizedSha256} ~ '^[0-9a-f]{64}$'
        and ${table.normalizedAt} is not null
      )`,
    ),
    check(
      'social_media_assets_media_moderation_check',
      sql`(
        ${table.mediaModerationDecision} is null
        and ${table.mediaModerationSchemaVersion} is null
        and ${table.mediaModerationPolicyVersion} is null
        and ${table.mediaClassifierParserVersion} is null
        and ${table.mediaOcrParserVersion} is null
        and ${table.mediaModerationFailureCode} is null
        and ${table.mediaModerationAttempts} is null
        and ${table.mediaModerationLatencyMs} is null
        and ${table.moderatedAt} is null
      ) or (
        ${table.mediaModerationDecision} in ('allow', 'review_required', 'reject')
        and ${table.normalizationVersion} = 1
        and ${table.mediaModerationSchemaVersion} = 1
        and ${table.mediaModerationPolicyVersion} = 'social-image-v1'
        and ${table.mediaClassifierParserVersion} = 1
        and ${table.mediaOcrParserVersion} = 1
        and ${table.mediaModerationAttempts} between 0 and 6
        and ${table.mediaModerationLatencyMs} between 0 and 240000
        and ${table.moderatedAt} is not null
      )`,
    ),
    check(
      'social_media_assets_media_moderation_state_check',
      sql`${table.mediaModerationDecision} is null or ${table.state} = 'deleted' or (${table.mediaModerationDecision} = 'allow' and ${table.manualReviewDecision} is null and ${table.appealPendingAt} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.mediaModerationDecision} = 'review_required' and ((${table.manualReviewDecision} is null and ${table.state} = 'review_required') or (${table.manualReviewDecision} is not distinct from 'allow' and ${table.appealPendingAt} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.manualReviewDecision} is not distinct from 'reject' and ${table.appealPendingAt} is null and ${table.state} = 'rejected'))) or (${table.mediaModerationDecision} = 'reject' and ((${table.manualReviewDecision} is null and ${table.appealPendingAt} is null and ${table.state} = 'rejected') or (${table.manualReviewDecision} is null and ${table.appealPendingAt} is not null and ${table.state} = 'review_required') or (${table.manualReviewDecision} is not distinct from 'allow' and ${table.appealPendingAt} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.manualReviewDecision} is not distinct from 'reject' and ${table.appealPendingAt} is null and ${table.state} = 'rejected')))`,
    ),
    check(
      'social_media_assets_manual_review_check',
      sql`(${table.manualReviewDecision} is null and ${table.manualReviewedAt} is null) or (${table.manualReviewDecision} in ('allow', 'reject') and ${table.manualReviewedAt} is not null and ${table.reviewRequiredAt} is not null and ${table.manualReviewedAt} >= ${table.reviewRequiredAt})`,
    ),
    check(
      'social_media_assets_appeal_pending_check',
      sql`${table.appealPendingAt} is null or (${table.state} = 'review_required' and ${table.manualReviewDecision} is null and ${table.manualReviewedAt} is null and ${table.publicDescriptor} is null and ${table.normalizedMasterObjectKey} is not null and ${table.originCleanupAt} is null and ${table.retentionUntil} is null and ${table.reviewRequiredAt} is not null and ${table.appealPendingAt} = ${table.reviewRequiredAt})`,
    ),
    check(
      'social_media_assets_media_moderation_failure_check',
      sql`${table.mediaModerationFailureCode} is null or ${table.mediaModerationFailureCode} in ('classifier_unavailable', 'classifier_timeout', 'classifier_retry_exhausted', 'classifier_invalid_result', 'classifier_non_retryable_failure', 'ocr_unavailable', 'ocr_timeout', 'ocr_retry_exhausted', 'ocr_invalid_result', 'ocr_non_retryable_failure')`,
    ),
    check(
      'social_media_assets_ocr_decision_check',
      sql`${table.ocrModerationDecision} is null or ${table.ocrModerationDecision} in ('allow', 'review_required', 'reject')`,
    ),
    check(
      'social_media_assets_moderation_json_check',
      sql`jsonb_typeof(${table.mediaClassifierSignals}) = 'array' and jsonb_typeof(${table.mediaFitnessContexts}) = 'array' and jsonb_typeof(${table.mediaRiskContexts}) = 'array' and jsonb_typeof(${table.ocrModerationReasonCodes}) = 'array' and jsonb_typeof(${table.mediaModerationReasonCodes}) = 'array'`,
    ),
    check(
      'social_media_assets_ocr_metadata_check',
      sql`(
        ${table.ocrTextHash} is null and ${table.ocrTextLength} is null
      ) or (
        ${table.ocrTextHash} ~ '^[0-9a-f]{64}$'
        and ${table.ocrTextLength} between 0 and 5000
      )`,
    ),
    check(
      'social_media_assets_reason_check',
      sql`(
        ${table.state} in ('review_required', 'rejected', 'failed', 'deleted')
        and ${table.stateReasonCode} is not null
      ) or (
        ${table.state} = 'quarantined'
        and (${table.stateReasonCode} is null or ${table.stateReasonCode} in ('worker_lease_expired', 'delivery_generation_failed'))
      ) or (
        ${table.state} not in ('quarantined', 'review_required', 'rejected', 'failed', 'deleted')
        and ${table.stateReasonCode} is null
      )`,
    ),
    check(
      'social_media_assets_processing_check',
      sql`(
        ${table.state} = 'processing'
        and ${table.processingToken} is not null
        and ${table.processingLeaseExpiresAt} is not null
        and ${table.processingLeaseExpiresAt} > ${table.lastTransitionAt}
      ) or (
        ${table.state} <> 'processing'
        and ${table.processingToken} is null
        and ${table.processingLeaseExpiresAt} is null
      )`,
    ),
    check(
      'social_media_assets_descriptor_check',
      sql`(
        ${table.state} = 'approved'
        and (${table.mediaModerationDecision} = 'allow' or ${table.manualReviewDecision} is not distinct from 'allow')
        and ${table.deliveryVersion} = 1
        and ${table.deliveryGeneratedAt} is not null
        and ${table.publicDescriptor} is not null
        and jsonb_typeof(${table.publicDescriptor}) = 'object'
        and (${table.publicDescriptor}->>'schemaVersion')::integer = 1
        and ${table.publicDescriptor}->>'assetId' = ${table.id}::text
        and ${table.publicDescriptor}->>'assetType' = ${table.assetType}
        and jsonb_typeof(${table.publicDescriptor}->'placeholder') = 'object'
        and jsonb_typeof(${table.publicDescriptor}->'variants') = 'object'
        and (
          (
            ${table.assetType} = 'avatar'
            and (${table.publicDescriptor}->'variants') ?& array['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512']
            and (${table.publicDescriptor}->'variants') - array['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512'] = '{}'::jsonb
          )
          or (
            ${table.assetType} in ('workout_post_image', 'story_image')
            and (${table.publicDescriptor}->'variants') ?& array['post_320', 'post_640', 'post_1080', 'post_1440']
            and (${table.publicDescriptor}->'variants') - array['post_320', 'post_640', 'post_1080', 'post_1440'] = '{}'::jsonb
          )
        )
      ) or (
        ${table.state} <> 'approved'
        and ${table.publicDescriptor} is null
      )`,
    ),
    check(
      'social_media_assets_delivery_metadata_check',
      sql`(
        ${table.deliveryVersion} is null
        and ${table.deliveryStartedAt} is null
        and ${table.deliveryGeneratedAt} is null
      ) or (
        ${table.deliveryVersion} = 1
        and ${table.deliveryStartedAt} is not null
        and (${table.mediaModerationDecision} = 'allow' or ${table.manualReviewDecision} is not distinct from 'allow')
        and (
          ${table.deliveryGeneratedAt} is null
          or ${table.deliveryGeneratedAt} >= ${table.deliveryStartedAt}
        )
      )`,
    ),
    check(
      'social_media_assets_cleanup_timestamp_check',
      sql`(
        ${table.originCleanupAt} is null
        or (
          ${table.normalizedAt} is not null
          and ${table.originCleanupAt} >= ${table.normalizedAt}
          and ${table.state} in ('approved', 'rejected', 'failed', 'deleted')
        )
      ) and (
        ${table.deliveryCleanupAt} is null
        or (
          ${table.state} = 'deleted'
          and ${table.deliveryStartedAt} is not null
          and ${table.deliveryCleanupAt} >= ${table.deliveryStartedAt}
        )
      )`,
    ),
    check(
      'social_media_assets_retention_check',
      sql`${table.retentionUntil} is null or ${table.retentionUntil} >= ${table.createdAt}`,
    ),
    check(
      'social_media_assets_timestamp_order_check',
      sql`${table.updatedAt} >= ${table.createdAt} and ${table.lastTransitionAt} >= ${table.createdAt}`,
    ),
  ],
);

export type SocialMediaAssetRow = typeof socialMediaAssets.$inferSelect;
export type NewSocialMediaAssetRow = typeof socialMediaAssets.$inferInsert;
