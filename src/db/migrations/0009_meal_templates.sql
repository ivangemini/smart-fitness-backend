CREATE TABLE IF NOT EXISTS "meal_templates" (
  "id" uuid PRIMARY KEY NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "revision" bigint DEFAULT 1 NOT NULL,
  "device_id" uuid,
  "updated_by" uuid,
  "user_id" uuid NOT NULL,
  "name" varchar(160) NOT NULL,
  "item_count" integer NOT NULL,
  "template_data" jsonb NOT NULL,
  CONSTRAINT "meal_templates_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "meal_templates_item_count_check" CHECK ("item_count" > 0),
  CONSTRAINT "meal_templates_template_data_check" CHECK (jsonb_typeof("template_data") = 'object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "meal_templates_user_id_id_unique"
  ON "meal_templates" USING btree ("user_id", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meal_templates_user_id_idx"
  ON "meal_templates" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meal_templates_name_idx"
  ON "meal_templates" USING btree ("name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meal_templates_updated_at_idx"
  ON "meal_templates" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meal_templates_revision_idx"
  ON "meal_templates" USING btree ("revision");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meal_templates_device_id_idx"
  ON "meal_templates" USING btree ("device_id");
