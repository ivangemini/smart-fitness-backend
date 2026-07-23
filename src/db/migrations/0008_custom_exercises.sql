CREATE TABLE IF NOT EXISTS "custom_exercises" (
  "id" uuid PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "revision" bigint DEFAULT 1 NOT NULL,
  "device_id" uuid,
  "updated_by" uuid,
  "user_id" uuid NOT NULL,
  "name" varchar(160) NOT NULL,
  "muscle_group" varchar(120),
  "is_custom" boolean DEFAULT true NOT NULL,
  "exercise_data" jsonb NOT NULL,
  CONSTRAINT "custom_exercises_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "custom_exercises_is_custom_check" CHECK ("is_custom" = true),
  CONSTRAINT "custom_exercises_exercise_data_check" CHECK (jsonb_typeof("exercise_data") = 'object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "custom_exercises_user_id_id_unique"
  ON "custom_exercises" USING btree ("user_id", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custom_exercises_user_id_idx"
  ON "custom_exercises" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custom_exercises_name_idx"
  ON "custom_exercises" USING btree ("name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custom_exercises_updated_at_idx"
  ON "custom_exercises" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custom_exercises_revision_idx"
  ON "custom_exercises" USING btree ("revision");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custom_exercises_device_id_idx"
  ON "custom_exercises" USING btree ("device_id");
