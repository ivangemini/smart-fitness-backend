ALTER TABLE "food_entries" ADD COLUMN "name" varchar(200);
--> statement-breakpoint
ALTER TABLE "food_entries" ADD COLUMN "brand_name" varchar(160);
--> statement-breakpoint
ALTER TABLE "food_entries" ADD COLUMN "source" varchar(32);
--> statement-breakpoint
ALTER TABLE "food_entries" ADD COLUMN "external_id" varchar(200);
--> statement-breakpoint
ALTER TABLE "food_entries" ADD COLUMN "entry_data" jsonb DEFAULT '{"schemaVersion":1}'::jsonb NOT NULL;
--> statement-breakpoint
UPDATE "food_entries"
SET
  "name" = COALESCE(NULLIF(BTRIM("notes"), ''), 'Food'),
  "source" = 'manual'
WHERE "name" IS NULL OR "source" IS NULL;
--> statement-breakpoint
ALTER TABLE "food_entries" ALTER COLUMN "name" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "food_entries" ALTER COLUMN "source" SET NOT NULL;
--> statement-breakpoint
CREATE INDEX "food_entries_source_idx" ON "food_entries" USING btree ("source");
