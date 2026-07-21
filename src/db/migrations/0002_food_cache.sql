CREATE TABLE IF NOT EXISTS "food_cache" (
  "id" uuid PRIMARY KEY NOT NULL,
  "barcode" varchar(64) NOT NULL,
  "barcode_type" varchar(16) NOT NULL,
  "source_provider" varchar(32) NOT NULL,
  "source_id" varchar(128) NOT NULL,
  "name" varchar(160) NOT NULL,
  "brand" varchar(160),
  "serving_base" varchar(8) NOT NULL,
  "nutrients_per_100g" jsonb,
  "nutrients_per_100ml" jsonb,
  "servings" jsonb NOT NULL,
  "verified" boolean NOT NULL DEFAULT false,
  "attribution" jsonb,
  "raw_payload" jsonb,
  "image_url" text,
  "confidence" varchar(16) NOT NULL DEFAULT 'high',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "food_cache_barcode_unique" ON "food_cache" ("barcode");
CREATE INDEX IF NOT EXISTS "food_cache_source_provider_idx" ON "food_cache" ("source_provider");
CREATE INDEX IF NOT EXISTS "food_cache_updated_at_idx" ON "food_cache" ("updated_at");
