CREATE TABLE IF NOT EXISTS "nutrition_library_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone,
  "revision" bigint DEFAULT 1 NOT NULL,
  "device_id" uuid,
  "updated_by" uuid,
  "user_id" uuid NOT NULL,
  "library_id" varchar(512) NOT NULL,
  "kind" varchar(32) NOT NULL,
  "name" varchar(240) NOT NULL,
  "snapshot" jsonb NOT NULL,
  CONSTRAINT "nutrition_library_items_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "nutrition_library_items_user_library_unique"
  ON "nutrition_library_items" USING btree ("user_id", "library_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nutrition_library_items_user_id_idx"
  ON "nutrition_library_items" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nutrition_library_items_kind_idx"
  ON "nutrition_library_items" USING btree ("kind");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nutrition_library_items_updated_at_idx"
  ON "nutrition_library_items" USING btree ("updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nutrition_library_items_revision_idx"
  ON "nutrition_library_items" USING btree ("revision");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nutrition_library_items_device_id_idx"
  ON "nutrition_library_items" USING btree ("device_id");
