ALTER TABLE "social_stories" ADD COLUMN "audience" varchar(24) DEFAULT 'following' NOT NULL;
ALTER TABLE "social_stories" ADD COLUMN "archived_at" timestamp with time zone;
ALTER TABLE "social_stories" ADD CONSTRAINT "social_stories_audience_check" CHECK ("audience" in ('following', 'close_friends'));
ALTER TABLE "social_stories" ADD CONSTRAINT "social_stories_archive_check" CHECK ("archived_at" is null or "archived_at" >= "expires_at");
CREATE INDEX "social_stories_owner_archive_idx" ON "social_stories" USING btree ("user_id", "archived_at", "id");

CREATE TABLE "social_story_close_friends" (
  "owner_user_id" uuid NOT NULL,
  "member_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_story_close_friends_pk" PRIMARY KEY("owner_user_id", "member_user_id"),
  CONSTRAINT "social_story_close_friends_not_self_check" CHECK ("owner_user_id" <> "member_user_id")
);
ALTER TABLE "social_story_close_friends" ADD CONSTRAINT "social_story_close_friends_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "social_story_close_friends" ADD CONSTRAINT "social_story_close_friends_member_user_id_users_id_fk" FOREIGN KEY ("member_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "social_story_close_friends" ADD CONSTRAINT "social_story_close_friends_follow_fk" FOREIGN KEY ("member_user_id", "owner_user_id") REFERENCES "public"."social_follows"("follower_user_id", "followed_user_id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "social_story_close_friends_owner_created_idx" ON "social_story_close_friends" USING btree ("owner_user_id", "created_at", "member_user_id");
CREATE INDEX "social_story_close_friends_member_idx" ON "social_story_close_friends" USING btree ("member_user_id");

CREATE OR REPLACE FUNCTION "social_story_close_friends_follow_cleanup"() RETURNS trigger AS $$
BEGIN
  DELETE FROM "social_story_close_friends"
  WHERE "owner_user_id" = OLD."followed_user_id"
    AND "member_user_id" = OLD."follower_user_id";
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "social_story_close_friends_follow_delete_trigger"
AFTER DELETE ON "social_follows"
FOR EACH ROW EXECUTE FUNCTION "social_story_close_friends_follow_cleanup"();

CREATE TABLE "social_story_replies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "story_id" uuid NOT NULL,
  "author_user_id" uuid NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "body" varchar(1000) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  CONSTRAINT "social_story_replies_idempotency_check" CHECK (char_length("idempotency_key") between 16 and 128),
  CONSTRAINT "social_story_replies_body_check" CHECK (char_length("body") between 1 and 1000)
);
ALTER TABLE "social_story_replies" ADD CONSTRAINT "social_story_replies_story_id_social_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."social_stories"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "social_story_replies" ADD CONSTRAINT "social_story_replies_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "social_story_replies_author_story_idempotency_unique" ON "social_story_replies" USING btree ("author_user_id", "story_id", "idempotency_key");
CREATE INDEX "social_story_replies_story_created_idx" ON "social_story_replies" USING btree ("story_id", "created_at", "id");
CREATE INDEX "social_story_replies_author_created_idx" ON "social_story_replies" USING btree ("author_user_id", "created_at", "id");

CREATE TABLE "social_story_highlights" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "title" varchar(80) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_story_highlights_title_check" CHECK (char_length("title") between 1 and 80)
);
ALTER TABLE "social_story_highlights" ADD CONSTRAINT "social_story_highlights_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "social_story_highlights_owner_updated_idx" ON "social_story_highlights" USING btree ("user_id", "updated_at", "id");

CREATE TABLE "social_story_highlight_items" (
  "highlight_id" uuid NOT NULL,
  "story_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "added_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_story_highlight_items_pk" PRIMARY KEY("highlight_id", "story_id"),
  CONSTRAINT "social_story_highlight_items_position_check" CHECK ("position" >= 0)
);
ALTER TABLE "social_story_highlight_items" ADD CONSTRAINT "social_story_highlight_items_highlight_id_social_story_highlights_id_fk" FOREIGN KEY ("highlight_id") REFERENCES "public"."social_story_highlights"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "social_story_highlight_items" ADD CONSTRAINT "social_story_highlight_items_story_id_social_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."social_stories"("id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "social_story_highlight_items_position_unique" ON "social_story_highlight_items" USING btree ("highlight_id", "position");
CREATE INDEX "social_story_highlight_items_story_idx" ON "social_story_highlight_items" USING btree ("story_id");

CREATE TABLE "social_story_push_preferences" (
  "user_id" uuid PRIMARY KEY NOT NULL,
  "interaction_push_enabled" boolean DEFAULT false NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "social_story_push_preferences" ADD CONSTRAINT "social_story_push_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "social_content_moderation_runs" DROP CONSTRAINT "social_content_moderation_runs_surface_check";
ALTER TABLE "social_content_moderation_runs" ADD CONSTRAINT "social_content_moderation_runs_surface_check" CHECK ("surface" in ('workout_caption', 'workout_comment', 'story_caption', 'story_overlay_text', 'story_reply', 'profile_username', 'profile_display_name', 'profile_bio', 'media_ocr'));

ALTER TABLE "social_notifications" DROP CONSTRAINT "social_notifications_type_check";
ALTER TABLE "social_notifications" DROP CONSTRAINT "social_notifications_target_shape_check";
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_type_check" CHECK ("type" in ('follow_request', 'follow_accepted', 'workout_reaction', 'workout_comment', 'story_like', 'story_reaction', 'story_reply'));
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_target_shape_check" CHECK ((
  ("type" in ('follow_request', 'follow_accepted') and "post_id" is null and "comment_id" is null and "story_id" is null)
  or ("type" = 'workout_reaction' and "post_id" is not null and "comment_id" is null and "story_id" is null)
  or ("type" = 'workout_comment' and "post_id" is not null and "comment_id" is not null and "story_id" is null)
  or ("type" in ('story_like', 'story_reaction', 'story_reply') and "post_id" is null and "comment_id" is null and "story_id" is not null)
));