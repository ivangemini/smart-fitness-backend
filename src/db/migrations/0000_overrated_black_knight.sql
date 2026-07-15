CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"email" varchar(320) NOT NULL,
	"display_name" varchar(160),
	"avatar_url" text
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"device_name" varchar(160) NOT NULL,
	"platform" varchar(32) NOT NULL,
	"app_version" varchar(64) NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid NOT NULL,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"refresh_token_hash" varchar(255) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "workout_templates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"description" text,
	"goal" varchar(160) NOT NULL,
	"difficulty" varchar(32) NOT NULL,
	"duration_weeks" integer NOT NULL,
	"cadence_per_week" integer NOT NULL,
	"template_data" jsonb
);
--> statement-breakpoint
CREATE TABLE "workout_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"workout_template_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"duration_minutes" integer,
	"status" varchar(32) NOT NULL,
	"notes" text,
	"session_data" jsonb
);
--> statement-breakpoint
CREATE TABLE "food_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"food_catalog_id" uuid,
	"consumed_at" timestamp with time zone NOT NULL,
	"meal_type" varchar(32) NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"unit" varchar(32) NOT NULL,
	"calories" integer NOT NULL,
	"protein_grams" numeric(10, 2) NOT NULL,
	"carbs_grams" numeric(10, 2) NOT NULL,
	"fat_grams" numeric(10, 2) NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "nutrition_targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"effective_to" timestamp with time zone,
	"calories" integer NOT NULL,
	"protein_grams" integer NOT NULL,
	"carbs_grams" integer NOT NULL,
	"fat_grams" integer NOT NULL,
	"fiber_grams" integer,
	"water_ml" integer
);
--> statement-breakpoint
CREATE TABLE "weight_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"value" numeric(8, 3) NOT NULL,
	"unit" varchar(16) NOT NULL,
	"source" varchar(64),
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "body_measurements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"measurement_type" varchar(64) NOT NULL,
	"body_part" varchar(64),
	"value" numeric(8, 3) NOT NULL,
	"unit" varchar(32) NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "training_programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"description" text,
	"goal" varchar(160) NOT NULL,
	"difficulty" varchar(32) NOT NULL,
	"duration_weeks" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"program_data" jsonb
);
--> statement-breakpoint
CREATE TABLE "exercise_catalog" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"name" varchar(160) NOT NULL,
	"category" varchar(120),
	"muscle_group" varchar(120),
	"equipment" varchar(160),
	"movement_pattern" varchar(120),
	"difficulty" varchar(32),
	"exercise_type" varchar(32),
	"estimated_setup_time" integer,
	"instructions" text,
	"tips" text,
	"is_custom" boolean DEFAULT false NOT NULL,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "food_catalog" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"name" varchar(160) NOT NULL,
	"brand" varchar(160),
	"barcode" varchar(64),
	"serving_size" integer NOT NULL,
	"serving_unit" varchar(32) NOT NULL,
	"calories" integer NOT NULL,
	"protein_grams" integer NOT NULL,
	"carbs_grams" integer NOT NULL,
	"fat_grams" integer NOT NULL,
	"fiber_grams" integer,
	"ingredients" text,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "sync_operations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"entity_type" varchar(96) NOT NULL,
	"entity_id" uuid NOT NULL,
	"operation_type" varchar(32) NOT NULL,
	"status" varchar(32) NOT NULL,
	"base_revision" bigint,
	"payload" jsonb,
	"error" jsonb,
	"idempotency_key" varchar(255) NOT NULL,
	"applied_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "conflicts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"revision" bigint DEFAULT 1 NOT NULL,
	"device_id" uuid,
	"updated_by" uuid,
	"user_id" uuid NOT NULL,
	"entity_type" varchar(96) NOT NULL,
	"entity_id" uuid NOT NULL,
	"conflict_type" varchar(64) NOT NULL,
	"status" varchar(32) NOT NULL,
	"base_revision" bigint,
	"local_revision" bigint,
	"remote_revision" bigint,
	"local_payload" jsonb,
	"remote_payload" jsonb,
	"resolved_payload" jsonb,
	"resolution_strategy" varchar(64),
	"reason" text,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_templates" ADD CONSTRAINT "workout_templates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_workout_template_id_workout_templates_id_fk" FOREIGN KEY ("workout_template_id") REFERENCES "public"."workout_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_food_catalog_id_food_catalog_id_fk" FOREIGN KEY ("food_catalog_id") REFERENCES "public"."food_catalog"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutrition_targets" ADD CONSTRAINT "nutrition_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weight_history" ADD CONSTRAINT "weight_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_programs" ADD CONSTRAINT "training_programs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflicts" ADD CONSTRAINT "conflicts_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflicts" ADD CONSTRAINT "conflicts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "users_updated_at_idx" ON "users" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "users_revision_idx" ON "users" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "users_device_id_idx" ON "users" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "devices_user_device_unique" ON "devices" USING btree ("user_id","device_name","platform");--> statement-breakpoint
CREATE INDEX "devices_user_id_idx" ON "devices" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "devices_updated_at_idx" ON "devices" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "devices_revision_idx" ON "devices" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "devices_device_id_idx" ON "devices" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_refresh_token_hash_unique" ON "sessions" USING btree ("refresh_token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_updated_at_idx" ON "sessions" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "sessions_revision_idx" ON "sessions" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "sessions_device_id_idx" ON "sessions" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "workout_templates_user_id_idx" ON "workout_templates" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "workout_templates_name_idx" ON "workout_templates" USING btree ("name");--> statement-breakpoint
CREATE INDEX "workout_templates_updated_at_idx" ON "workout_templates" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "workout_templates_revision_idx" ON "workout_templates" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "workout_templates_device_id_idx" ON "workout_templates" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "workout_sessions_user_id_idx" ON "workout_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "workout_sessions_template_id_idx" ON "workout_sessions" USING btree ("workout_template_id");--> statement-breakpoint
CREATE INDEX "workout_sessions_started_at_idx" ON "workout_sessions" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "workout_sessions_updated_at_idx" ON "workout_sessions" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "workout_sessions_revision_idx" ON "workout_sessions" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "workout_sessions_device_id_idx" ON "workout_sessions" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "food_entries_user_id_idx" ON "food_entries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "food_entries_food_catalog_id_idx" ON "food_entries" USING btree ("food_catalog_id");--> statement-breakpoint
CREATE INDEX "food_entries_consumed_at_idx" ON "food_entries" USING btree ("consumed_at");--> statement-breakpoint
CREATE INDEX "food_entries_updated_at_idx" ON "food_entries" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "food_entries_revision_idx" ON "food_entries" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "food_entries_device_id_idx" ON "food_entries" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "nutrition_targets_user_id_idx" ON "nutrition_targets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "nutrition_targets_effective_from_idx" ON "nutrition_targets" USING btree ("effective_from");--> statement-breakpoint
CREATE INDEX "nutrition_targets_updated_at_idx" ON "nutrition_targets" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "nutrition_targets_revision_idx" ON "nutrition_targets" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "nutrition_targets_device_id_idx" ON "nutrition_targets" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "weight_history_user_id_idx" ON "weight_history" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "weight_history_measured_at_idx" ON "weight_history" USING btree ("measured_at");--> statement-breakpoint
CREATE INDEX "weight_history_updated_at_idx" ON "weight_history" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "weight_history_revision_idx" ON "weight_history" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "weight_history_device_id_idx" ON "weight_history" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "body_measurements_user_id_idx" ON "body_measurements" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "body_measurements_measured_at_idx" ON "body_measurements" USING btree ("measured_at");--> statement-breakpoint
CREATE INDEX "body_measurements_updated_at_idx" ON "body_measurements" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "body_measurements_revision_idx" ON "body_measurements" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "body_measurements_device_id_idx" ON "body_measurements" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "training_programs_user_id_idx" ON "training_programs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "training_programs_name_idx" ON "training_programs" USING btree ("name");--> statement-breakpoint
CREATE INDEX "training_programs_updated_at_idx" ON "training_programs" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "training_programs_revision_idx" ON "training_programs" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "training_programs_device_id_idx" ON "training_programs" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "exercise_catalog_name_unique" ON "exercise_catalog" USING btree ("name");--> statement-breakpoint
CREATE INDEX "exercise_catalog_updated_at_idx" ON "exercise_catalog" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "exercise_catalog_revision_idx" ON "exercise_catalog" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "exercise_catalog_device_id_idx" ON "exercise_catalog" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "food_catalog_name_unique" ON "food_catalog" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "food_catalog_barcode_unique" ON "food_catalog" USING btree ("barcode");--> statement-breakpoint
CREATE INDEX "food_catalog_brand_idx" ON "food_catalog" USING btree ("brand");--> statement-breakpoint
CREATE INDEX "food_catalog_updated_at_idx" ON "food_catalog" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "food_catalog_revision_idx" ON "food_catalog" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "food_catalog_device_id_idx" ON "food_catalog" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "sync_operations_user_id_idx" ON "sync_operations" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sync_operations_idempotency_key_unique" ON "sync_operations" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "sync_operations_entity_idx" ON "sync_operations" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "sync_operations_updated_at_idx" ON "sync_operations" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "sync_operations_revision_idx" ON "sync_operations" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "sync_operations_device_id_idx" ON "sync_operations" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "conflicts_user_id_idx" ON "conflicts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conflicts_entity_unique" ON "conflicts" USING btree ("user_id","entity_type","entity_id","base_revision");--> statement-breakpoint
CREATE INDEX "conflicts_status_idx" ON "conflicts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "conflicts_updated_at_idx" ON "conflicts" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "conflicts_revision_idx" ON "conflicts" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "conflicts_device_id_idx" ON "conflicts" USING btree ("device_id");