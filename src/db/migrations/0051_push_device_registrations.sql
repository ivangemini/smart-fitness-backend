CREATE TABLE IF NOT EXISTS "push_device_registrations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "device_id" varchar(160) NOT NULL,
  "platform" varchar(16) NOT NULL,
  "provider" varchar(16) NOT NULL,
  "token" varchar(4096) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "invalidated_at" timestamp with time zone
);

DO $$ BEGIN
 ALTER TABLE "push_device_registrations"
 ADD CONSTRAINT "push_device_registrations_user_id_users_id_fk"
 FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
 ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "push_device_registrations_user_device_unique"
  ON "push_device_registrations" USING btree ("user_id", "device_id");
CREATE UNIQUE INDEX IF NOT EXISTS "push_device_registrations_provider_token_unique"
  ON "push_device_registrations" USING btree ("provider", "token");
CREATE INDEX IF NOT EXISTS "push_device_registrations_user_active_idx"
  ON "push_device_registrations" USING btree ("user_id", "invalidated_at");
