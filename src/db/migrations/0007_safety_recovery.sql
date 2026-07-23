CREATE TABLE IF NOT EXISTS "user_limitations" (
  "id" uuid PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "revision" bigint DEFAULT 1 NOT NULL,
  "device_id" uuid,
  "updated_by" uuid,
  "user_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL,
  "body_region" varchar(64) NOT NULL,
  "side" varchar(24) NOT NULL,
  "severity" varchar(16) NOT NULL,
  "status" varchar(16) NOT NULL,
  "training_impact" varchar(32) NOT NULL,
  "movement_patterns" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "onset_date" date,
  "resolved_date" date,
  "notes" text,
  CONSTRAINT "user_limitations_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "user_limitations_kind_check"
    CHECK ("kind" IN ('injury', 'pain', 'mobility', 'medical_restriction', 'other')),
  CONSTRAINT "user_limitations_body_region_check"
    CHECK ("body_region" IN ('neck', 'shoulder', 'elbow', 'wrist_hand', 'upper_back', 'lower_back', 'hip', 'knee', 'ankle_foot', 'chest', 'abdomen', 'systemic', 'other')),
  CONSTRAINT "user_limitations_side_check"
    CHECK ("side" IN ('left', 'right', 'bilateral', 'midline', 'not_applicable')),
  CONSTRAINT "user_limitations_severity_check"
    CHECK ("severity" IN ('mild', 'moderate', 'severe')),
  CONSTRAINT "user_limitations_status_check"
    CHECK ("status" IN ('active', 'resolved')),
  CONSTRAINT "user_limitations_training_impact_check"
    CHECK ("training_impact" IN ('monitor', 'reduce_load', 'avoid_movement', 'pause_training')),
  CONSTRAINT "user_limitations_movement_patterns_check"
    CHECK (jsonb_typeof("movement_patterns") = 'array'),
  CONSTRAINT "user_limitations_resolution_check"
    CHECK (("status" = 'active' AND "resolved_date" IS NULL) OR ("status" = 'resolved' AND "resolved_date" IS NOT NULL)),
  CONSTRAINT "user_limitations_dates_check"
    CHECK ("onset_date" IS NULL OR "resolved_date" IS NULL OR "resolved_date" >= "onset_date")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_limitations_user_id_id_unique"
  ON "user_limitations" USING btree ("user_id", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_limitations_user_status_idx"
  ON "user_limitations" USING btree ("user_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_limitations_training_impact_idx"
  ON "user_limitations" USING btree ("training_impact");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_limitations_body_region_idx"
  ON "user_limitations" USING btree ("body_region");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_limitations_updated_at_idx"
  ON "user_limitations" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_limitations_revision_idx"
  ON "user_limitations" USING btree ("revision");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_limitations_device_id_idx"
  ON "user_limitations" USING btree ("device_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "recovery_check_ins" (
  "id" uuid PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "revision" bigint DEFAULT 1 NOT NULL,
  "device_id" uuid,
  "updated_by" uuid,
  "user_id" uuid NOT NULL,
  "recorded_at" timestamp with time zone NOT NULL,
  "sleep_duration_hours" numeric(4, 2),
  "sleep_quality" smallint,
  "fatigue" smallint,
  "soreness" smallint,
  "stress" smallint,
  "pain_interference" smallint,
  "readiness" smallint,
  "notes" text,
  CONSTRAINT "recovery_check_ins_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "recovery_check_ins_sleep_duration_check"
    CHECK ("sleep_duration_hours" IS NULL OR ("sleep_duration_hours" >= 0 AND "sleep_duration_hours" <= 24)),
  CONSTRAINT "recovery_check_ins_sleep_quality_check"
    CHECK ("sleep_quality" IS NULL OR ("sleep_quality" >= 1 AND "sleep_quality" <= 5)),
  CONSTRAINT "recovery_check_ins_fatigue_check"
    CHECK ("fatigue" IS NULL OR ("fatigue" >= 1 AND "fatigue" <= 5)),
  CONSTRAINT "recovery_check_ins_soreness_check"
    CHECK ("soreness" IS NULL OR ("soreness" >= 0 AND "soreness" <= 5)),
  CONSTRAINT "recovery_check_ins_stress_check"
    CHECK ("stress" IS NULL OR ("stress" >= 1 AND "stress" <= 5)),
  CONSTRAINT "recovery_check_ins_pain_interference_check"
    CHECK ("pain_interference" IS NULL OR ("pain_interference" >= 0 AND "pain_interference" <= 5)),
  CONSTRAINT "recovery_check_ins_readiness_check"
    CHECK ("readiness" IS NULL OR ("readiness" >= 1 AND "readiness" <= 5)),
  CONSTRAINT "recovery_check_ins_has_signal_check"
    CHECK ("sleep_duration_hours" IS NOT NULL OR "sleep_quality" IS NOT NULL OR "fatigue" IS NOT NULL OR "soreness" IS NOT NULL OR "stress" IS NOT NULL OR "pain_interference" IS NOT NULL OR "readiness" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "recovery_check_ins_user_recorded_at_unique"
  ON "recovery_check_ins" USING btree ("user_id", "recorded_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recovery_check_ins_user_recorded_at_idx"
  ON "recovery_check_ins" USING btree ("user_id", "recorded_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recovery_check_ins_updated_at_idx"
  ON "recovery_check_ins" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recovery_check_ins_revision_idx"
  ON "recovery_check_ins" USING btree ("revision");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recovery_check_ins_device_id_idx"
  ON "recovery_check_ins" USING btree ("device_id");
