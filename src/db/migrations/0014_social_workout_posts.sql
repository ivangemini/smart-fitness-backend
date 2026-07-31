CREATE TABLE IF NOT EXISTS "social_workout_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "source_workout_session_id" uuid,
  "source_workout_revision" bigint NOT NULL,
  "snapshot_version" integer DEFAULT 1 NOT NULL,
  "snapshot" jsonb NOT NULL,
  "caption" text,
  "idempotency_key" varchar(128) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  CONSTRAINT "social_workout_posts_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_workout_posts_source_workout_session_id_workout_sessions_id_fk"
    FOREIGN KEY ("source_workout_session_id") REFERENCES "public"."workout_sessions"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "social_workout_posts_snapshot_version_check"
    CHECK ("snapshot_version" = 1),
  CONSTRAINT "social_workout_posts_caption_length_check"
    CHECK ("caption" IS NULL OR char_length("caption") <= 1000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_workout_posts_user_idempotency_unique"
  ON "social_workout_posts" USING btree ("user_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_workout_posts_user_created_idx"
  ON "social_workout_posts" USING btree ("user_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_workout_posts_source_session_idx"
  ON "social_workout_posts" USING btree ("source_workout_session_id");
