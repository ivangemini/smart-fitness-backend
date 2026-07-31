CREATE TABLE IF NOT EXISTS "social_notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "actor_user_id" uuid NOT NULL,
  "type" varchar(32) NOT NULL,
  "post_id" uuid,
  "comment_id" uuid,
  "dedupe_key" varchar(160) NOT NULL,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_notifications_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_notifications_actor_user_id_users_id_fk"
    FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_notifications_post_id_social_workout_posts_id_fk"
    FOREIGN KEY ("post_id") REFERENCES "public"."social_workout_posts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_notifications_comment_id_social_workout_comments_id_fk"
    FOREIGN KEY ("comment_id") REFERENCES "public"."social_workout_comments"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_notifications_not_self_check"
    CHECK ("user_id" <> "actor_user_id"),
  CONSTRAINT "social_notifications_type_check"
    CHECK ("type" in ('follow_request', 'follow_accepted', 'workout_reaction', 'workout_comment')),
  CONSTRAINT "social_notifications_target_shape_check"
    CHECK (
      ("type" in ('follow_request', 'follow_accepted') and "post_id" is null and "comment_id" is null)
      or ("type" = 'workout_reaction' and "post_id" is not null and "comment_id" is null)
      or ("type" = 'workout_comment' and "post_id" is not null and "comment_id" is not null)
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_notifications_user_dedupe_unique"
  ON "social_notifications" USING btree ("user_id", "dedupe_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_notifications_user_created_idx"
  ON "social_notifications" USING btree ("user_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_notifications_user_read_idx"
  ON "social_notifications" USING btree ("user_id", "read_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_notifications_actor_idx"
  ON "social_notifications" USING btree ("actor_user_id");
