CREATE TABLE IF NOT EXISTS "social_follows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "follower_user_id" uuid NOT NULL,
  "followed_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_follows_follower_user_id_users_id_fk"
    FOREIGN KEY ("follower_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_follows_followed_user_id_users_id_fk"
    FOREIGN KEY ("followed_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_follows_not_self_check"
    CHECK ("follower_user_id" <> "followed_user_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_follows_pair_unique"
  ON "social_follows" USING btree ("follower_user_id", "followed_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_follows_follower_idx"
  ON "social_follows" USING btree ("follower_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_follows_followed_idx"
  ON "social_follows" USING btree ("followed_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_follow_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "requester_user_id" uuid NOT NULL,
  "target_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_follow_requests_requester_user_id_users_id_fk"
    FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_follow_requests_target_user_id_users_id_fk"
    FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_follow_requests_not_self_check"
    CHECK ("requester_user_id" <> "target_user_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_follow_requests_pair_unique"
  ON "social_follow_requests" USING btree ("requester_user_id", "target_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_follow_requests_requester_idx"
  ON "social_follow_requests" USING btree ("requester_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_follow_requests_target_idx"
  ON "social_follow_requests" USING btree ("target_user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_blocks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "blocker_user_id" uuid NOT NULL,
  "blocked_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_blocks_blocker_user_id_users_id_fk"
    FOREIGN KEY ("blocker_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_blocks_blocked_user_id_users_id_fk"
    FOREIGN KEY ("blocked_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_blocks_not_self_check"
    CHECK ("blocker_user_id" <> "blocked_user_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_blocks_pair_unique"
  ON "social_blocks" USING btree ("blocker_user_id", "blocked_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_blocks_blocker_idx"
  ON "social_blocks" USING btree ("blocker_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_blocks_blocked_idx"
  ON "social_blocks" USING btree ("blocked_user_id");
