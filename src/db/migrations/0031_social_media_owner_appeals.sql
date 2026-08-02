ALTER TABLE "social_media_assets"
  ADD COLUMN IF NOT EXISTS "appeal_pending_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "social_media_assets"
SET "retention_until" = coalesce("rejected_at", "updated_at") + interval '14 days'
WHERE "state" = 'rejected' AND "retention_until" is null;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_media_appeals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "asset_id" uuid NOT NULL,
  "owner_id" uuid NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "request_hash" char(64) NOT NULL,
  "reason_code" varchar(64) NOT NULL,
  "statement" varchar(500),
  "status" varchar(32) DEFAULT 'pending' NOT NULL,
  "submitted_state_version" integer NOT NULL,
  "reopened_state_version" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  CONSTRAINT "social_media_appeals_asset_id_social_media_assets_id_fk"
    FOREIGN KEY ("asset_id") REFERENCES "public"."social_media_assets"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_appeals_owner_id_users_id_fk"
    FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_appeals_idempotency_check"
    CHECK (length("idempotency_key") between 16 and 128),
  CONSTRAINT "social_media_appeals_request_hash_check"
    CHECK ("request_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "social_media_appeals_reason_check"
    CHECK ("reason_code" in (
      'fitness_context_misclassified', 'progress_photo_misclassified',
      'medical_or_recovery_context', 'personal_data_corrected', 'other'
    )),
  CONSTRAINT "social_media_appeals_statement_check"
    CHECK (
      "statement" is null
      or (length("statement") between 1 and 500 and "statement" = btrim("statement"))
    ),
  CONSTRAINT "social_media_appeals_other_statement_check"
    CHECK ("reason_code" <> 'other' or "statement" is not null),
  CONSTRAINT "social_media_appeals_status_check"
    CHECK ("status" in ('pending', 'approved', 'rejected')),
  CONSTRAINT "social_media_appeals_version_check"
    CHECK (
      "submitted_state_version" >= 1
      and "reopened_state_version" = "submitted_state_version" + 1
    ),
  CONSTRAINT "social_media_appeals_resolution_check"
    CHECK (
      ("status" = 'pending' and "resolved_at" is null)
      or (
        "status" in ('approved', 'rejected')
        and "resolved_at" is not null
        and "resolved_at" >= "created_at"
      )
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_media_appeals_asset_unique"
  ON "social_media_appeals" USING btree ("asset_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_media_appeals_owner_idempotency_unique"
  ON "social_media_appeals" USING btree ("owner_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_appeals_status_created_idx"
  ON "social_media_appeals" USING btree ("status", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_retention_cleanup_idx"
  ON "social_media_assets" USING btree
  ("state", "retention_until", "origin_cleanup_at", "id");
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
      and "appeal_pending_at" is null
      and "state" in ('quarantined', 'processing', 'approved')
    )
    or (
      "media_moderation_decision" = 'review_required'
      and (
        (
          "manual_review_decision" is null
          and "state" = 'review_required'
        )
        or (
          "manual_review_decision" is not distinct from 'allow'
          and "appeal_pending_at" is null
          and "state" in ('quarantined', 'processing', 'approved')
        )
        or (
          "manual_review_decision" is not distinct from 'reject'
          and "appeal_pending_at" is null
          and "state" = 'rejected'
        )
      )
    )
    or (
      "media_moderation_decision" = 'reject'
      and (
        (
          "manual_review_decision" is null
          and "appeal_pending_at" is null
          and "state" = 'rejected'
        )
        or (
          "manual_review_decision" is null
          and "appeal_pending_at" is not null
          and "state" = 'review_required'
        )
        or (
          "manual_review_decision" is not distinct from 'allow'
          and "appeal_pending_at" is null
          and "state" in ('quarantined', 'processing', 'approved')
        )
        or (
          "manual_review_decision" is not distinct from 'reject'
          and "appeal_pending_at" is null
          and "state" = 'rejected'
        )
      )
    )
  );
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  DROP CONSTRAINT IF EXISTS "social_media_assets_manual_review_check";
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_manual_review_check"
  CHECK ((
    "manual_review_decision" is null
    and "manual_reviewed_at" is null
  ) or (
    "manual_review_decision" in ('allow', 'reject')
    and "manual_reviewed_at" is not null
    and "review_required_at" is not null
    and "manual_reviewed_at" >= "review_required_at"
  ));
--> statement-breakpoint
ALTER TABLE "social_media_assets"
  ADD CONSTRAINT "social_media_assets_appeal_pending_check"
  CHECK (
    "appeal_pending_at" is null
    or (
      "state" = 'review_required'
      and "manual_review_decision" is null
      and "manual_reviewed_at" is null
      and "public_descriptor" is null
      and "normalized_master_object_key" is not null
      and "origin_cleanup_at" is null
      and "retention_until" is null
      and "review_required_at" is not null
      and "appeal_pending_at" = "review_required_at"
    )
  );
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "protect_social_media_appeal_submission"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'social media appeals are retained with the asset'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW."asset_id" is distinct from OLD."asset_id"
    or NEW."owner_id" is distinct from OLD."owner_id"
    or NEW."idempotency_key" is distinct from OLD."idempotency_key"
    or NEW."request_hash" is distinct from OLD."request_hash"
    or NEW."reason_code" is distinct from OLD."reason_code"
    or NEW."statement" is distinct from OLD."statement"
    or NEW."submitted_state_version" is distinct from OLD."submitted_state_version"
    or NEW."reopened_state_version" is distinct from OLD."reopened_state_version"
    or NEW."created_at" is distinct from OLD."created_at"
  ) THEN
    RAISE EXCEPTION 'social media appeal submission is immutable'
      USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_media_appeals_submission_guard"
  ON "social_media_appeals";
--> statement-breakpoint
CREATE TRIGGER "social_media_appeals_submission_guard"
BEFORE UPDATE OR DELETE ON "social_media_appeals"
FOR EACH ROW EXECUTE FUNCTION "protect_social_media_appeal_submission"();
