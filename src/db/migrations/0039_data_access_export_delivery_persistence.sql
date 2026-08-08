CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_requests_id_user_unique"
  ON "data_access_export_requests" USING btree ("id", "user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "data_access_export_artifacts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "artifact_reference" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "request_id" uuid NOT NULL,
  "delivery_schema_version" integer NOT NULL,
  "object_key" varchar(256) NOT NULL,
  "filename" varchar(128) NOT NULL,
  "media_type" varchar(64) NOT NULL,
  "byte_length" integer NOT NULL,
  "sha256" char(64) NOT NULL,
  "state" varchar(32) NOT NULL,
  "failure_code" varchar(64),
  "state_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "available_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "failed_at" timestamp with time zone,
  "deleted_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "data_access_export_artifacts_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_artifacts_request_id_data_access_export_requests_id_fk"
    FOREIGN KEY ("request_id") REFERENCES "public"."data_access_export_requests"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_artifacts_request_owner_fk"
    FOREIGN KEY ("request_id", "user_id")
    REFERENCES "public"."data_access_export_requests"("id", "user_id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_artifacts_delivery_schema_check"
    CHECK ("delivery_schema_version" = 1),
  CONSTRAINT "data_access_export_artifacts_object_key_check"
    CHECK ("object_key" = 'private/data-access-export/v1/' || "artifact_reference"::text || '.json'),
  CONSTRAINT "data_access_export_artifacts_filename_check"
    CHECK ("filename" = 'smart-fitness-data-export.json'),
  CONSTRAINT "data_access_export_artifacts_media_type_check"
    CHECK ("media_type" = 'application/json'),
  CONSTRAINT "data_access_export_artifacts_byte_length_check"
    CHECK ("byte_length" between 1 and 8388608),
  CONSTRAINT "data_access_export_artifacts_sha256_check"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "data_access_export_artifacts_state_check"
    CHECK ("state" in ('pending_storage', 'available', 'revoked', 'failed', 'deleted')),
  CONSTRAINT "data_access_export_artifacts_failure_code_check"
    CHECK ("failure_code" IS NULL OR "failure_code" in ('storage_unavailable', 'storage_integrity_mismatch', 'cleanup_failed')),
  CONSTRAINT "data_access_export_artifacts_state_version_check"
    CHECK ("state_version" >= 1),
  CONSTRAINT "data_access_export_artifacts_retention_check"
    CHECK ("expires_at" > "created_at" AND "expires_at" <= "created_at" + interval '24 hours'),
  CONSTRAINT "data_access_export_artifacts_timestamp_check"
    CHECK (
      ("available_at" IS NULL OR "available_at" >= "created_at")
      AND ("revoked_at" IS NULL OR "revoked_at" >= "created_at")
      AND ("failed_at" IS NULL OR "failed_at" >= "created_at")
      AND ("deleted_at" IS NULL OR "deleted_at" >= "created_at")
    ),
  CONSTRAINT "data_access_export_artifacts_lifecycle_shape_check"
    CHECK (
      (
        "state" = 'pending_storage'
        AND "available_at" IS NULL
        AND "revoked_at" IS NULL
        AND "failed_at" IS NULL
        AND "deleted_at" IS NULL
        AND "failure_code" IS NULL
      ) OR (
        "state" = 'available'
        AND "available_at" IS NOT NULL
        AND "revoked_at" IS NULL
        AND "failed_at" IS NULL
        AND "deleted_at" IS NULL
        AND "failure_code" IS NULL
      ) OR (
        "state" = 'revoked'
        AND "revoked_at" IS NOT NULL
        AND "failed_at" IS NULL
        AND "deleted_at" IS NULL
        AND "failure_code" IS NULL
      ) OR (
        "state" = 'failed'
        AND "failed_at" IS NOT NULL
        AND "deleted_at" IS NULL
        AND "failure_code" IS NOT NULL
      ) OR (
        "state" = 'deleted'
        AND "deleted_at" IS NOT NULL
      )
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_artifacts_reference_unique"
  ON "data_access_export_artifacts" USING btree ("artifact_reference");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_artifacts_request_unique"
  ON "data_access_export_artifacts" USING btree ("request_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_artifacts_object_key_unique"
  ON "data_access_export_artifacts" USING btree ("object_key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_artifacts_id_user_unique"
  ON "data_access_export_artifacts" USING btree ("id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_artifacts_user_created_idx"
  ON "data_access_export_artifacts" USING btree ("user_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_artifacts_state_expiry_idx"
  ON "data_access_export_artifacts" USING btree ("state", "expires_at", "id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "data_access_export_download_grants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "artifact_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "delivery_schema_version" integer NOT NULL,
  "token_hash" char(64) NOT NULL,
  "issued_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "data_access_export_download_grants_artifact_id_data_access_export_artifacts_id_fk"
    FOREIGN KEY ("artifact_id") REFERENCES "public"."data_access_export_artifacts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_download_grants_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_download_grants_artifact_owner_fk"
    FOREIGN KEY ("artifact_id", "user_id")
    REFERENCES "public"."data_access_export_artifacts"("id", "user_id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_download_grants_delivery_schema_check"
    CHECK ("delivery_schema_version" = 1),
  CONSTRAINT "data_access_export_download_grants_token_hash_check"
    CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "data_access_export_download_grants_window_check"
    CHECK ("expires_at" > "issued_at" AND "expires_at" <= "issued_at" + interval '15 minutes'),
  CONSTRAINT "data_access_export_download_grants_revocation_check"
    CHECK ("revoked_at" IS NULL OR "revoked_at" >= "issued_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_download_grants_token_hash_unique"
  ON "data_access_export_download_grants" USING btree ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_download_grants_artifact_expiry_idx"
  ON "data_access_export_download_grants" USING btree ("artifact_id", "expires_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_download_grants_user_artifact_idx"
  ON "data_access_export_download_grants" USING btree ("user_id", "artifact_id", "id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "data_access_export_cleanup_operations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "artifact_id" uuid NOT NULL,
  "status" varchar(16) DEFAULT 'pending' NOT NULL,
  "due_at" timestamp with time zone NOT NULL,
  "claim_token" uuid,
  "claim_lease_expires_at" timestamp with time zone,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "last_error_code" varchar(80),
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "data_access_export_cleanup_operations_artifact_id_data_access_export_artifacts_id_fk"
    FOREIGN KEY ("artifact_id") REFERENCES "public"."data_access_export_artifacts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_cleanup_operations_status_check"
    CHECK ("status" in ('pending', 'claimed', 'completed')),
  CONSTRAINT "data_access_export_cleanup_operations_claim_check"
    CHECK (
      (
        "status" = 'claimed'
        AND "claim_token" IS NOT NULL
        AND "claim_lease_expires_at" IS NOT NULL
        AND "completed_at" IS NULL
      ) OR (
        "status" = 'pending'
        AND "claim_token" IS NULL
        AND "claim_lease_expires_at" IS NULL
        AND "completed_at" IS NULL
      ) OR (
        "status" = 'completed'
        AND "claim_token" IS NULL
        AND "claim_lease_expires_at" IS NULL
        AND "completed_at" IS NOT NULL
      )
    ),
  CONSTRAINT "data_access_export_cleanup_operations_attempt_check"
    CHECK ("attempt_count" between 0 and 100),
  CONSTRAINT "data_access_export_cleanup_operations_error_check"
    CHECK ("last_error_code" IS NULL OR "last_error_code" ~ '^[A-Z0-9_]{3,80}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_cleanup_operations_artifact_unique"
  ON "data_access_export_cleanup_operations" USING btree ("artifact_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_cleanup_operations_due_idx"
  ON "data_access_export_cleanup_operations" USING btree ("status", "due_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_cleanup_operations_lease_idx"
  ON "data_access_export_cleanup_operations" USING btree ("status", "claim_lease_expires_at", "id");
