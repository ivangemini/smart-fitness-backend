ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_type_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_type_check"
  CHECK ("asset_type" IN ('avatar', 'workout_post_image', 'story_image'));
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_descriptor_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_descriptor_check"
  CHECK (
    (
      "state" = 'approved'
      AND ("media_moderation_decision" = 'allow' OR "manual_review_decision" IS NOT DISTINCT FROM 'allow')
      AND "delivery_version" = 1
      AND "delivery_generated_at" IS NOT NULL
      AND "public_descriptor" IS NOT NULL
      AND jsonb_typeof("public_descriptor") = 'object'
      AND ("public_descriptor"->>'schemaVersion')::integer = 1
      AND "public_descriptor"->>'assetId' = "id"::text
      AND "public_descriptor"->>'assetType' = "asset_type"
      AND jsonb_typeof("public_descriptor"->'placeholder') = 'object'
      AND jsonb_typeof("public_descriptor"->'variants') = 'object'
      AND (
        (
          "asset_type" = 'avatar'
          AND ("public_descriptor"->'variants') ?& array['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512']
          AND ("public_descriptor"->'variants') - array['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512'] = '{}'::jsonb
        )
        OR (
          "asset_type" IN ('workout_post_image', 'story_image')
          AND ("public_descriptor"->'variants') ?& array['post_320', 'post_640', 'post_1080', 'post_1440']
          AND ("public_descriptor"->'variants') - array['post_320', 'post_640', 'post_1080', 'post_1440'] = '{}'::jsonb
        )
      )
    )
    OR (
      "state" <> 'approved'
      AND "public_descriptor" IS NULL
    )
  );
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_stories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "media_asset_id" uuid NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "deleted_at" timestamp with time zone,
  CONSTRAINT "social_stories_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_stories_media_asset_id_social_media_assets_id_fk"
    FOREIGN KEY ("media_asset_id") REFERENCES "public"."social_media_assets"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_stories_idempotency_check"
    CHECK (char_length("idempotency_key") BETWEEN 16 AND 128),
  CONSTRAINT "social_stories_expiry_check"
    CHECK ("expires_at" > "created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_stories_owner_idempotency_unique"
  ON "social_stories" USING btree ("user_id", "idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_stories_media_asset_unique"
  ON "social_stories" USING btree ("media_asset_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_stories_owner_created_idx"
  ON "social_stories" USING btree ("user_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_stories_active_expiry_idx"
  ON "social_stories" USING btree ("expires_at", "created_at", "id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_story_views" (
  "story_id" uuid NOT NULL,
  "viewer_user_id" uuid NOT NULL,
  "viewed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_story_views_story_viewer_pk"
    PRIMARY KEY ("story_id", "viewer_user_id"),
  CONSTRAINT "social_story_views_story_id_social_stories_id_fk"
    FOREIGN KEY ("story_id") REFERENCES "public"."social_stories"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_story_views_viewer_user_id_users_id_fk"
    FOREIGN KEY ("viewer_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_story_views_viewer_viewed_idx"
  ON "social_story_views" USING btree ("viewer_user_id", "viewed_at", "story_id");
