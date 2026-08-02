ALTER TABLE "social_media_assets"
  ADD COLUMN IF NOT EXISTS "normalization_version" integer,
  ADD COLUMN IF NOT EXISTS "normalized_master_object_key" varchar(512),
  ADD COLUMN IF NOT EXISTS "normalized_media_type" varchar(32),
  ADD COLUMN IF NOT EXISTS "normalized_byte_size" integer,
  ADD COLUMN IF NOT EXISTS "normalized_width" integer,
  ADD COLUMN IF NOT EXISTS "normalized_height" integer,
  ADD COLUMN IF NOT EXISTS "normalized_pixel_count" bigint,
  ADD COLUMN IF NOT EXISTS "normalized_sha256" varchar(64),
  ADD COLUMN IF NOT EXISTS "media_moderation_schema_version" integer,
  ADD COLUMN IF NOT EXISTS "media_moderation_policy_version" varchar(64),
  ADD COLUMN IF NOT EXISTS "media_classifier_parser_version" integer,
  ADD COLUMN IF NOT EXISTS "media_ocr_parser_version" integer,
  ADD COLUMN IF NOT EXISTS "media_classifier_provider_identifier" varchar(80),
  ADD COLUMN IF NOT EXISTS "media_classifier_model_identifier" varchar(160),
  ADD COLUMN IF NOT EXISTS "media_ocr_provider_identifier" varchar(80),
  ADD COLUMN IF NOT EXISTS "media_ocr_model_identifier" varchar(160),
  ADD COLUMN IF NOT EXISTS "media_classifier_signals" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "media_fitness_contexts" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "media_risk_contexts" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "ocr_text_hash" varchar(64),
  ADD COLUMN IF NOT EXISTS "ocr_text_length" integer,
  ADD COLUMN IF NOT EXISTS "ocr_moderation_decision" varchar(32),
  ADD COLUMN IF NOT EXISTS "ocr_moderation_reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "media_moderation_decision" varchar(32),
  ADD COLUMN IF NOT EXISTS "media_moderation_reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "media_moderation_failure_code" varchar(64),
  ADD COLUMN IF NOT EXISTS "media_moderation_attempts" integer,
  ADD COLUMN IF NOT EXISTS "media_moderation_latency_ms" integer,
  ADD COLUMN IF NOT EXISTS "normalized_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "moderated_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_moderation_candidate_idx"
  ON "social_media_assets" USING btree
  ("state", "media_moderation_decision", "quarantined_at", "id");
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_reason_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_reason_check"
  CHECK ((
    "state" in ('review_required', 'rejected', 'failed', 'deleted')
    and "state_reason_code" is not null
  ) or (
    "state" = 'quarantined'
    and ("state_reason_code" is null or "state_reason_code" = 'worker_lease_expired')
  ) or (
    "state" not in ('quarantined', 'review_required', 'rejected', 'failed', 'deleted')
    and "state_reason_code" is null
  ));
--> statement-breakpoint
ALTER TABLE "social_content_moderation_runs"
  DROP CONSTRAINT IF EXISTS "social_content_moderation_runs_surface_check";
--> statement-breakpoint
ALTER TABLE "social_content_moderation_runs"
  ADD CONSTRAINT "social_content_moderation_runs_surface_check"
  CHECK ("surface" in (
    'workout_caption', 'workout_comment', 'profile_username',
    'profile_display_name', 'profile_bio', 'media_ocr'
  ));
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_normalization_metadata_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_normalization_metadata_check"
      CHECK ((
        "normalization_version" is null
        and "normalized_master_object_key" is null
        and "normalized_media_type" is null
        and "normalized_byte_size" is null
        and "normalized_width" is null
        and "normalized_height" is null
        and "normalized_pixel_count" is null
        and "normalized_sha256" is null
        and "normalized_at" is null
      ) or (
        "normalization_version" = 1
        and "normalized_master_object_key" like 'private/moderation/v1/%'
        and "normalized_media_type" = 'image/jpeg'
        and "normalized_byte_size" between 1 and 8388608
        and "normalized_width" between 1 and 2048
        and "normalized_height" between 1 and 2048
        and "normalized_pixel_count" = "normalized_width"::bigint * "normalized_height"::bigint
        and "normalized_pixel_count" between 1 and 4194304
        and "normalized_sha256" ~ '^[0-9a-f]{64}$'
        and "normalized_at" is not null
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_media_moderation_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_media_moderation_check"
      CHECK ((
        "media_moderation_decision" is null
        and "media_moderation_schema_version" is null
        and "media_moderation_policy_version" is null
        and "media_classifier_parser_version" is null
        and "media_ocr_parser_version" is null
        and "media_moderation_failure_code" is null
        and "media_moderation_attempts" is null
        and "media_moderation_latency_ms" is null
        and "moderated_at" is null
      ) or (
        "media_moderation_decision" in ('allow', 'review_required', 'reject')
        and "normalization_version" = 1
        and "media_moderation_schema_version" = 1
        and "media_moderation_policy_version" = 'social-image-v1'
        and "media_classifier_parser_version" = 1
        and "media_ocr_parser_version" = 1
        and "media_moderation_attempts" between 0 and 6
        and "media_moderation_latency_ms" between 0 and 240000
        and "moderated_at" is not null
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_media_moderation_state_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_media_moderation_state_check"
      CHECK (
        "media_moderation_decision" is null
        or "state" = 'deleted'
        or ("media_moderation_decision" = 'allow' and "state" in ('quarantined', 'approved'))
        or ("media_moderation_decision" = 'review_required' and "state" = 'review_required')
        or ("media_moderation_decision" = 'reject' and "state" = 'rejected')
      );
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_media_moderation_failure_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_media_moderation_failure_check"
      CHECK ("media_moderation_failure_code" is null or "media_moderation_failure_code" in (
        'classifier_unavailable', 'classifier_timeout',
        'classifier_retry_exhausted', 'classifier_invalid_result',
        'classifier_non_retryable_failure', 'ocr_unavailable', 'ocr_timeout',
        'ocr_retry_exhausted', 'ocr_invalid_result',
        'ocr_non_retryable_failure'
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_ocr_metadata_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_ocr_metadata_check"
      CHECK ((
        "ocr_text_hash" is null and "ocr_text_length" is null
      ) or (
        "ocr_text_hash" ~ '^[0-9a-f]{64}$'
        and "ocr_text_length" between 0 and 5000
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_ocr_decision_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_ocr_decision_check"
      CHECK ("ocr_moderation_decision" is null or "ocr_moderation_decision" in (
        'allow', 'review_required', 'reject'
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_moderation_json_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_moderation_json_check"
      CHECK (
        jsonb_typeof("media_classifier_signals") = 'array'
        and jsonb_typeof("media_fitness_contexts") = 'array'
        and jsonb_typeof("media_risk_contexts") = 'array'
        and jsonb_typeof("ocr_moderation_reason_codes") = 'array'
        and jsonb_typeof("media_moderation_reason_codes") = 'array'
      );
  END IF;
END $$;
