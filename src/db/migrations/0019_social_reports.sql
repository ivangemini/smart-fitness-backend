CREATE TABLE IF NOT EXISTS "social_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "reporter_user_id" uuid NOT NULL,
  "target_type" varchar(32) NOT NULL,
  "target_user_id" uuid NOT NULL,
  "post_id" uuid,
  "comment_id" uuid,
  "reason" varchar(32) NOT NULL,
  "status" varchar(32) DEFAULT 'received' NOT NULL,
  "dedupe_key" varchar(192) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_reports_reporter_user_id_users_id_fk"
    FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_reports_target_user_id_users_id_fk"
    FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_reports_post_id_social_workout_posts_id_fk"
    FOREIGN KEY ("post_id") REFERENCES "public"."social_workout_posts"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_reports_comment_id_social_workout_comments_id_fk"
    FOREIGN KEY ("comment_id") REFERENCES "public"."social_workout_comments"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_reports_not_self_check"
    CHECK ("reporter_user_id" <> "target_user_id"),
  CONSTRAINT "social_reports_target_type_check"
    CHECK ("target_type" in ('profile', 'workout_post', 'workout_comment')),
  CONSTRAINT "social_reports_reason_check"
    CHECK ("reason" in ('spam', 'harassment', 'hate_speech', 'violence', 'sexual_content', 'self_harm', 'privacy', 'impersonation', 'other')),
  CONSTRAINT "social_reports_status_check"
    CHECK ("status" in ('received', 'reviewing', 'actioned', 'dismissed')),
  CONSTRAINT "social_reports_target_shape_check"
    CHECK (
      ("target_type" = 'profile' and "post_id" is null and "comment_id" is null)
      or ("target_type" = 'workout_post' and "post_id" is not null and "comment_id" is null)
      or ("target_type" = 'workout_comment' and "post_id" is not null and "comment_id" is not null)
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_reports_reporter_dedupe_unique"
  ON "social_reports" USING btree ("reporter_user_id", "dedupe_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reports_target_user_idx"
  ON "social_reports" USING btree ("target_user_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reports_post_idx"
  ON "social_reports" USING btree ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reports_comment_idx"
  ON "social_reports" USING btree ("comment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reports_status_created_idx"
  ON "social_reports" USING btree ("status", "created_at");
