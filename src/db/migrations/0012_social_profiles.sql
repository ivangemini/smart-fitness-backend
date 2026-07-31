CREATE TABLE IF NOT EXISTS "social_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "username" varchar(30) NOT NULL,
  "display_name" varchar(80) NOT NULL,
  "bio" varchar(280),
  "avatar_url" text,
  "visibility" varchar(16) DEFAULT 'public' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_profiles_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_profiles_username_format_check"
    CHECK ("username" ~ '^[a-z0-9_]{3,30}$'),
  CONSTRAINT "social_profiles_visibility_check"
    CHECK ("visibility" in ('public', 'private'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_profiles_user_unique"
  ON "social_profiles" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_profiles_username_unique"
  ON "social_profiles" USING btree ("username");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_profiles_visibility_idx"
  ON "social_profiles" USING btree ("visibility");
