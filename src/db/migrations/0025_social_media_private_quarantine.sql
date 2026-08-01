ALTER TABLE "social_media_assets"
  ADD COLUMN IF NOT EXISTS "quarantine_object_key" varchar(512),
  ADD COLUMN IF NOT EXISTS "upload_expires_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "declared_media_type" varchar(32),
  ADD COLUMN IF NOT EXISTS "declared_byte_size" integer,
  ADD COLUMN IF NOT EXISTS "upload_attempt_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "validation_version" integer,
  ADD COLUMN IF NOT EXISTS "validated_media_type" varchar(32),
  ADD COLUMN IF NOT EXISTS "validated_byte_size" integer,
  ADD COLUMN IF NOT EXISTS "source_width" integer,
  ADD COLUMN IF NOT EXISTS "source_height" integer,
  ADD COLUMN IF NOT EXISTS "source_pixel_count" bigint,
  ADD COLUMN IF NOT EXISTS "source_sha256" varchar(64);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_assets_upload_expiry_idx"
  ON "social_media_assets" USING btree ("state", "upload_expires_at", "id");
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_upload_metadata_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_upload_metadata_check"
      CHECK ((
        "quarantine_object_key" is null
        and "upload_expires_at" is null
        and "declared_media_type" is null
        and "declared_byte_size" is null
      ) or (
        "quarantine_object_key" is not null
        and "upload_expires_at" is not null
        and "declared_media_type" in ('image/jpeg', 'image/png', 'image/heic', 'image/heif')
        and "declared_byte_size" between 1 and 15728640
        and "quarantine_object_key" like 'private/quarantine/v1/%'
      ));
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_upload_attempt_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_upload_attempt_check"
      CHECK ("upload_attempt_count" between 0 and 20);
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_media_assets_validation_metadata_check'
  ) THEN
    ALTER TABLE "social_media_assets"
      ADD CONSTRAINT "social_media_assets_validation_metadata_check"
      CHECK ((
        "validation_version" is null
        and "validated_media_type" is null
        and "validated_byte_size" is null
        and "source_width" is null
        and "source_height" is null
        and "source_pixel_count" is null
        and "source_sha256" is null
      ) or (
        "validation_version" = 1
        and "validated_media_type" in ('image/jpeg', 'image/png', 'image/heic', 'image/heif')
        and "validated_byte_size" between 1 and 15728640
        and "source_width" between 1 and 12000
        and "source_height" between 1 and 12000
        and "source_pixel_count" = "source_width"::bigint * "source_height"::bigint
        and "source_pixel_count" between 1 and 40000000
        and "source_sha256" ~ '^[0-9a-f]{64}$'
      ));
  END IF;
END $$;
