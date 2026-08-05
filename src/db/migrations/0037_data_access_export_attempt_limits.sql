CREATE TABLE IF NOT EXISTS "data_access_export_attempt_limits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "policy_key" varchar(64) NOT NULL,
  "window_seconds" integer NOT NULL,
  "window_started_at" timestamp with time zone NOT NULL,
  "request_count" integer DEFAULT 1 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "data_access_export_attempt_limits_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "data_access_export_attempt_limits_policy_key_check"
    CHECK (char_length(btrim("policy_key")) between 1 and 64),
  CONSTRAINT "data_access_export_attempt_limits_window_seconds_check"
    CHECK ("window_seconds" between 1 and 86400),
  CONSTRAINT "data_access_export_attempt_limits_request_count_check"
    CHECK ("request_count" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "data_access_export_attempt_limits_user_policy_unique"
  ON "data_access_export_attempt_limits" USING btree ("user_id", "policy_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_access_export_attempt_limits_updated_idx"
  ON "data_access_export_attempt_limits" USING btree ("updated_at");
