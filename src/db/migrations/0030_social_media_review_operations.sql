ALTER TABLE "social_media_assets"
  ADD COLUMN IF NOT EXISTS "manual_review_decision" varchar(32),
  ADD COLUMN IF NOT EXISTS "manual_reviewed_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_media_review_actions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "asset_id" uuid NOT NULL,
  "operator_id" varchar(80) NOT NULL,
  "action" varchar(32) NOT NULL,
  "reason_code" varchar(64) NOT NULL,
  "from_state" varchar(32) NOT NULL,
  "to_state" varchar(32) NOT NULL,
  "from_state_version" integer NOT NULL,
  "to_state_version" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_media_review_actions_asset_id_social_media_assets_id_fk"
    FOREIGN KEY ("asset_id") REFERENCES "public"."social_media_assets"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_review_actions_operator_check"
    CHECK ("operator_id" ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'),
  CONSTRAINT "social_media_review_actions_action_check"
    CHECK ("action" in ('approve', 'reject')),
  CONSTRAINT "social_media_review_actions_reason_check"
    CHECK ("reason_code" in (
      'fitness_context_allowed', 'no_policy_violation',
      'policy_violation_confirmed', 'possible_minor_safety',
      'personal_data_exposure', 'other_policy_violation'
    )),
  CONSTRAINT "social_media_review_actions_transition_check"
    CHECK (
      "from_state" = 'review_required'
      and (
        ("action" = 'approve' and "to_state" = 'quarantined')
        or ("action" = 'reject' and "to_state" = 'rejected')
      )
    ),
  CONSTRAINT "social_media_review_actions_version_check"
    CHECK (
      "from_state_version" >= 1
      and "to_state_version" = "from_state_version" + 1
    )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_review_actions_asset_created_idx"
  ON "social_media_review_actions" USING btree
  ("asset_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_review_actions_operator_created_idx"
  ON "social_media_review_actions" USING btree
  ("operator_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_manual_review_queue_idx"
  ON "social_media_assets" USING btree
  ("state", "manual_review_decision", "review_required_at", "id");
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
      and "manual_review_decision" is null
      and "state" in ('quarantined', 'processing', 'approved')
    )
    or (
      "media_moderation_decision" = 'review_required'
      and (
        ("manual_review_decision" is null and "state" = 'review_required')
        or (
          "manual_review_decision" = 'allow'
          and "state" in ('quarantined', 'processing', 'approved')
        )
        or (
          "manual_review_decision" = 'reject'
          and "state" = 'rejected'
        )
      )
    )
    or (
      "media_moderation_decision" = 'reject'
      and "manual_review_decision" is null
      and "state" = 'rejected'
    )
  );
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_manual_review_check"
  CHECK ((
    "manual_review_decision" is null
    and "manual_reviewed_at" is null
  ) or (
    "manual_review_decision" in ('allow', 'reject')
    and "manual_reviewed_at" is not null
    and "media_moderation_decision" = 'review_required'
    and "review_required_at" is not null
    and "manual_reviewed_at" >= "review_required_at"
  ));
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_descriptor_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_descriptor_check"
  CHECK ((
    "state" = 'approved'
    and (
      "media_moderation_decision" = 'allow'
      or "manual_review_decision" = 'allow'
    )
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
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_delivery_metadata_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_delivery_metadata_check"
  CHECK ((
    "delivery_version" is null
    and "delivery_started_at" is null
    and "delivery_generated_at" is null
  ) or (
    "delivery_version" = 1
    and "delivery_started_at" is not null
    and (
      "media_moderation_decision" = 'allow'
      or "manual_review_decision" = 'allow'
    )
    and (
      "delivery_generated_at" is null
      or "delivery_generated_at" >= "delivery_started_at"
    )
  ));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "prevent_social_media_review_action_mutation"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'social media review actions are append-only'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'social media review actions are append-only'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_media_review_actions_append_only"
  ON "social_media_review_actions";
--> statement-breakpoint
CREATE TRIGGER "social_media_review_actions_append_only"
BEFORE UPDATE OR DELETE ON "social_media_review_actions"
FOR EACH ROW EXECUTE FUNCTION "prevent_social_media_review_action_mutation"();
