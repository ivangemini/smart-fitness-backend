ALTER TABLE "social_notifications" ADD COLUMN IF NOT EXISTS "story_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_story_id_social_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."social_stories"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "social_notifications" DROP CONSTRAINT IF EXISTS "social_notifications_type_check";
--> statement-breakpoint
ALTER TABLE "social_notifications" DROP CONSTRAINT IF EXISTS "social_notifications_target_shape_check";
--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_type_check" CHECK ("type" in ('follow_request', 'follow_accepted', 'workout_reaction', 'workout_comment', 'story_like', 'story_reaction'));
--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_target_shape_check" CHECK (
  ("type" in ('follow_request', 'follow_accepted') and "post_id" is null and "comment_id" is null and "story_id" is null)
  or ("type" = 'workout_reaction' and "post_id" is not null and "comment_id" is null and "story_id" is null)
  or ("type" = 'workout_comment' and "post_id" is not null and "comment_id" is not null and "story_id" is null)
  or ("type" in ('story_like', 'story_reaction') and "post_id" is null and "comment_id" is null and "story_id" is not null)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_notifications_story_idx" ON "social_notifications" USING btree ("story_id");
