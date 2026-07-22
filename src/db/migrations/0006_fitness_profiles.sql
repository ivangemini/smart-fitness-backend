CREATE TABLE IF NOT EXISTS "fitness_profiles" (
  "id" uuid PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "revision" bigint DEFAULT 1 NOT NULL,
  "device_id" uuid,
  "updated_by" uuid,
  "user_id" uuid NOT NULL,
  "date_of_birth" date,
  "calculation_sex" varchar(16),
  "height_cm" numeric(6, 2),
  "goal" varchar(32),
  "activity_level" varchar(32),
  "training_experience" varchar(32),
  "training_days_per_week" smallint,
  "target_weight_kg" numeric(7, 3),
  "target_weekly_weight_change_kg" numeric(6, 3),
  CONSTRAINT "fitness_profiles_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "fitness_profiles_calculation_sex_check"
    CHECK ("calculation_sex" IS NULL OR "calculation_sex" IN ('male', 'female')),
  CONSTRAINT "fitness_profiles_height_cm_check"
    CHECK ("height_cm" IS NULL OR ("height_cm" >= 50 AND "height_cm" <= 300)),
  CONSTRAINT "fitness_profiles_goal_check"
    CHECK ("goal" IS NULL OR "goal" IN ('maintain', 'fat_loss', 'muscle_gain', 'recomposition')),
  CONSTRAINT "fitness_profiles_activity_level_check"
    CHECK ("activity_level" IS NULL OR "activity_level" IN ('sedentary', 'light', 'moderate', 'high', 'very_high')),
  CONSTRAINT "fitness_profiles_training_experience_check"
    CHECK ("training_experience" IS NULL OR "training_experience" IN ('beginner', 'intermediate', 'advanced')),
  CONSTRAINT "fitness_profiles_training_days_check"
    CHECK ("training_days_per_week" IS NULL OR ("training_days_per_week" >= 0 AND "training_days_per_week" <= 7)),
  CONSTRAINT "fitness_profiles_target_weight_check"
    CHECK ("target_weight_kg" IS NULL OR ("target_weight_kg" > 0 AND "target_weight_kg" <= 1000)),
  CONSTRAINT "fitness_profiles_weekly_change_check"
    CHECK ("target_weekly_weight_change_kg" IS NULL OR ("target_weekly_weight_change_kg" >= -5 AND "target_weekly_weight_change_kg" <= 5))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "fitness_profiles_user_id_unique"
  ON "fitness_profiles" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fitness_profiles_goal_idx"
  ON "fitness_profiles" USING btree ("goal");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fitness_profiles_updated_at_idx"
  ON "fitness_profiles" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fitness_profiles_revision_idx"
  ON "fitness_profiles" USING btree ("revision");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fitness_profiles_device_id_idx"
  ON "fitness_profiles" USING btree ("device_id");
