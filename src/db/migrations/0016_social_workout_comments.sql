CREATE TABLE IF NOT EXISTS "social_workout_comments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "post_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "body" text NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_workout_comments_post_id_social_workout_posts_id_fk"
    FOREIGN KEY ("post_id") REFERENCES "public"."social_workout_posts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_workout_comments_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_workout_comments_body_length_check"
    CHECK (char_length("body") between 1 and 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_workout_comments_user_idempotency_unique"
  ON "social_workout_comments" USING btree ("user_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_workout_comments_post_created_idx"
  ON "social_workout_comments" USING btree ("post_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_workout_comments_user_idx"
  ON "social_workout_comments" USING btree ("user_id");
