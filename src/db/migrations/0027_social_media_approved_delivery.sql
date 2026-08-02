-- Social S7.4 approved derivative delivery metadata and constraints.
ALTER TABLE "social_media_assets"
  ADD COLUMN IF NOT EXISTS "delivery_version" integer,
  ADD COLUMN IF NOT EXISTS "delivery_started_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "delivery_generated_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "origin_cleanup_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "delivery_cleanup_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_delivery_candidate_idx"
  ON "social_media_assets" USING btree
  ("state", "media_moderation_decision", "delivery_generated_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_cleanup_candidate_idx"
  ON "social_media_assets" USING btree
  ("state", "origin_cleanup_at", "delivery_cleanup_at", "id");
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_media_moderation_state_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_media_moderation_state_check"
  CHECK (
    "media_moderation_decision" is null
    or "state" = 'deleted'
    or (
      "media_moderation_decision" = 'allow'
      and "state" in ('quarantined', 'processing', 'approved')
    )
    or (
      "media_moderation_decision" = 'review_required'
      and "state" = 'review_required'
    )
    or (
      "media_moderation_decision" = 'reject'
      and "state" = 'rejected'
    )
  );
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
    and (
      "state_reason_code" is null
      or "state_reason_code" in (
        'worker_lease_expired', 'delivery_generation_failed'
      )
    )
  ) or (
    "state" not in (
      'quarantined', 'review_required', 'rejected', 'failed', 'deleted'
    )
    and "state_reason_code" is null
  ));
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_descriptor_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_descriptor_check"
  CHECK ((
    "state" = 'approved'
    and "media_moderation_decision" = 'allow'
    and "delivery_version" = 1
    and "delivery_generated_at" is not null
    and "public_descriptor" is not null
    and jsonb_typeof("public_descriptor") = 'object'
    and ("public_descriptor"->>'schemaVersion')::integer = 1
    and "public_descriptor"->>'assetId' = "id"::text
    and "public_descriptor"->>'assetType' = "asset_type"
    and jsonb_typeof("public_descriptor"->'placeholder') = 'object'
    and jsonb_typeof("public_descriptor"->'variants') = 'object'
    and (
      (
        "asset_type" = 'avatar'
        and ("public_descriptor"->'variants') ?& array['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512']
        and ("public_descriptor"->'variants') - array['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512'] = '{}'::jsonb
      )
      or (
        "asset_type" = 'workout_post_image'
        and ("public_descriptor"->'variants') ?& array['post_320', 'post_640', 'post_1080', 'post_1440']
        and ("public_descriptor"->'variants') - array['post_320', 'post_640', 'post_1080', 'post_1440'] = '{}'::jsonb
      )
    )
  ) or (
    "state" <> 'approved'
    and "public_descriptor" is null
  ));
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_delivery_metadata_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_delivery_metadata_check"
      CHECK ((
        "delivery_version" is null
        and "delivery_started_at" is null
        and "delivery_generated_at" is null
      ) or (
        "delivery_version" = 1
        and "delivery_started_at" is not null
        and "media_moderation_decision" = 'allow'
        and (
          "delivery_generated_at" is null
          or "delivery_generated_at" >= "delivery_started_at"
        )
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_cleanup_timestamp_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_cleanup_timestamp_check"
      CHECK ((
        "origin_cleanup_at" is null
        or (
          "normalized_at" is not null
          and "origin_cleanup_at" >= "normalized_at"
          and "state" in ('approved', 'rejected', 'failed', 'deleted')
        )
      ) and (
        "delivery_cleanup_at" is null
        or (
          "state" = 'deleted'
          and "delivery_started_at" is not null
          and "delivery_cleanup_at" >= "delivery_started_at"
        )
      ));
  END IF;
END $$;
--> statement-breakpoint
