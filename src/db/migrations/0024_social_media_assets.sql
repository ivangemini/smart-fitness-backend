CREATE TABLE IF NOT EXISTS "social_media_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "asset_type" varchar(32) NOT NULL,
  "state" varchar(32) DEFAULT 'upload_pending' NOT NULL,
  "lifecycle_version" integer DEFAULT 1 NOT NULL,
  "state_version" integer DEFAULT 1 NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "request_hash" varchar(64) NOT NULL,
  "state_reason_code" varchar(64),
  "processing_token" uuid,
  "processing_lease_expires_at" timestamp with time zone,
  "public_descriptor" jsonb,
  "retention_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_transition_at" timestamp with time zone DEFAULT now() NOT NULL,
  "quarantined_at" timestamp with time zone,
  "processing_started_at" timestamp with time zone,
  "review_required_at" timestamp with time zone,
  "approved_at" timestamp with time zone,
  "rejected_at" timestamp with time zone,
  "failed_at" timestamp with time zone,
  "deleted_at" timestamp with time zone,
  CONSTRAINT "social_media_assets_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_assets_type_check"
    CHECK ("asset_type" in ('avatar', 'workout_post_image')),
  CONSTRAINT "social_media_assets_state_check"
    CHECK ("state" in ('upload_pending', 'quarantined', 'processing', 'review_required', 'approved', 'rejected', 'failed', 'deleted')),
  CONSTRAINT "social_media_assets_version_check"
    CHECK ("lifecycle_version" = 1 and "state_version" >= 1),
  CONSTRAINT "social_media_assets_idempotency_check"
    CHECK (char_length("idempotency_key") between 16 and 128),
  CONSTRAINT "social_media_assets_request_hash_check"
    CHECK ("request_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "social_media_assets_reason_check"
    CHECK ((
      "state" in ('review_required', 'rejected', 'failed', 'deleted')
      and "state_reason_code" is not null
    ) or (
      "state" not in ('review_required', 'rejected', 'failed', 'deleted')
      and "state_reason_code" is null
    )),
  CONSTRAINT "social_media_assets_processing_check"
    CHECK ((
      "state" = 'processing'
      and "processing_token" is not null
      and "processing_lease_expires_at" is not null
      and "processing_lease_expires_at" > "last_transition_at"
    ) or (
      "state" <> 'processing'
      and "processing_token" is null
      and "processing_lease_expires_at" is null
    )),
  CONSTRAINT "social_media_assets_descriptor_check"
    CHECK ((
      "state" = 'approved'
      and "public_descriptor" is not null
      and jsonb_typeof("public_descriptor") = 'object'
    ) or (
      "state" <> 'approved'
      and "public_descriptor" is null
    )),
  CONSTRAINT "social_media_assets_retention_check"
    CHECK ("retention_until" is null or "retention_until" >= "created_at"),
  CONSTRAINT "social_media_assets_timestamp_order_check"
    CHECK ("updated_at" >= "created_at" and "last_transition_at" >= "created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_media_assets_owner_idempotency_unique"
  ON "social_media_assets" USING btree ("user_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_owner_state_updated_idx"
  ON "social_media_assets" USING btree ("user_id", "state", "updated_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_processing_lease_idx"
  ON "social_media_assets" USING btree ("state", "processing_lease_expires_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_retention_idx"
  ON "social_media_assets" USING btree ("state", "retention_until", "id");
