CREATE TABLE IF NOT EXISTS "data_access_export_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "request_reference" varchar(128) NOT NULL,
  "audit_schema_version" integer NOT NULL,
  "preparation_schema_version" integer NOT NULL,
  "format" varchar(16) NOT NULL,
  "surface_ids" jsonb NOT NULL,
  "request_fingerprint" char(64) NOT NULL,
  "idempotency_key_hash" char(64),
  "identity_reverified_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "data_access_export_requests_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_requests_audit_schema_version_check"
    CHECK ("audit_schema_version" = 1),
  CONSTRAINT "data_access_export_requests_preparation_schema_version_check"
    CHECK ("preparation_schema_version" = 1),
  CONSTRAINT "data_access_export_requests_format_check"
    CHECK ("format" = 'json_v1'),
  CONSTRAINT "data_access_export_requests_surface_ids_check"
    CHECK (
      jsonb_typeof("surface_ids") = 'array'
      AND jsonb_array_length("surface_ids") BETWEEN 1 AND 7
      AND "surface_ids" <@ '["profile_and_account_metadata","workouts_programs_and_exercises","nutrition_and_meal_data","progress_measurements_and_weight","limitations_recovery_and_safety_context","coach_reviews_proposals_and_run_history","social_relationships_and_account_activity"]'::jsonb
    ),
  CONSTRAINT "data_access_export_requests_request_fingerprint_check"
    CHECK ("request_fingerprint" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "data_access_export_requests_idempotency_key_hash_check"
    CHECK (
      "idempotency_key_hash" IS NULL
      OR "idempotency_key_hash" ~ '^[0-9a-f]{64}$'
    ),
  CONSTRAINT "data_access_export_requests_reverification_time_check"
    CHECK ("identity_reverified_at" <= "created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_requests_reference_unique"
  ON "data_access_export_requests" USING btree ("request_reference");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_requests_user_idempotency_unique"
  ON "data_access_export_requests" USING btree ("user_id", "idempotency_key_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_requests_user_created_idx"
  ON "data_access_export_requests" USING btree ("user_id", "created_at", "id");
