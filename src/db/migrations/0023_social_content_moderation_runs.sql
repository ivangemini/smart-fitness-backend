CREATE TABLE IF NOT EXISTS "social_content_moderation_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "surface" varchar(40) NOT NULL,
  "submission_key" varchar(192) NOT NULL,
  "content_hash" varchar(64) NOT NULL,
  "schema_version" integer NOT NULL,
  "policy_version" varchar(64) NOT NULL,
  "provider_identifier" varchar(80),
  "model_identifier" varchar(160),
  "category_results" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "decision" varchar(32) NOT NULL,
  "reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "attempts" integer NOT NULL,
  "latency_ms" integer NOT NULL,
  "terminal_state" varchar(32) NOT NULL,
  "failure_code" varchar(64),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_content_moderation_runs_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_content_moderation_runs_surface_check"
    CHECK ("surface" in ('workout_caption', 'workout_comment', 'profile_username', 'profile_display_name', 'profile_bio')),
  CONSTRAINT "social_content_moderation_runs_hash_check"
    CHECK ("content_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "social_content_moderation_runs_versions_check"
    CHECK ("schema_version" = 1 and char_length("policy_version") between 1 and 64),
  CONSTRAINT "social_content_moderation_runs_decision_check"
    CHECK ("decision" in ('allow', 'review_required', 'reject')),
  CONSTRAINT "social_content_moderation_runs_attempts_check"
    CHECK ("attempts" between 0 and 3),
  CONSTRAINT "social_content_moderation_runs_latency_check"
    CHECK ("latency_ms" between 0 and 120000),
  CONSTRAINT "social_content_moderation_runs_terminal_check"
    CHECK ("terminal_state" in ('completed', 'unavailable', 'timeout', 'retryable_failure', 'invalid_result', 'failed')),
  CONSTRAINT "social_content_moderation_runs_failure_check"
    CHECK ("failure_code" is null or "failure_code" in ('provider_unavailable', 'provider_timeout', 'provider_retry_exhausted', 'provider_invalid_result', 'provider_non_retryable_failure')),
  CONSTRAINT "social_content_moderation_runs_json_check"
    CHECK (jsonb_typeof("category_results") = 'array' and jsonb_typeof("reason_codes") = 'array'),
  CONSTRAINT "social_content_moderation_runs_finished_check"
    CHECK ("finished_at" >= "created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_content_moderation_runs_submission_unique"
  ON "social_content_moderation_runs" USING btree ("user_id", "surface", "submission_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_content_moderation_runs_user_created_idx"
  ON "social_content_moderation_runs" USING btree ("user_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_content_moderation_runs_hash_idx"
  ON "social_content_moderation_runs" USING btree ("user_id", "content_hash");
