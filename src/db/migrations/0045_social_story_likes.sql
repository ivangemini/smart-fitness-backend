CREATE TABLE IF NOT EXISTS "social_story_likes" (
  "id" uuid PRIMARY KEY NOT NULL,
  "story_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_story_likes_story_id_social_stories_id_fk"
    FOREIGN KEY ("story_id") REFERENCES "public"."social_stories"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_story_likes_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_story_likes_story_user_unique"
  ON "social_story_likes" USING btree ("story_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_story_likes_story_idx"
  ON "social_story_likes" USING btree ("story_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_story_likes_user_idx"
  ON "social_story_likes" USING btree ("user_id");
