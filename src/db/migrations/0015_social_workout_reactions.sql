CREATE TABLE IF NOT EXISTS "social_workout_reactions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "post_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_workout_reactions_post_id_social_workout_posts_id_fk"
    FOREIGN KEY ("post_id") REFERENCES "public"."social_workout_posts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_workout_reactions_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_workout_reactions_post_user_unique"
  ON "social_workout_reactions" USING btree ("post_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_workout_reactions_post_idx"
  ON "social_workout_reactions" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_workout_reactions_user_idx"
  ON "social_workout_reactions" USING btree ("user_id");
