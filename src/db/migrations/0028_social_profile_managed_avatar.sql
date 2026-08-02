-- Social S7.5 managed avatar profile binding.
ALTER TABLE "social_profiles"
  ADD COLUMN IF NOT EXISTS "avatar_media_asset_id" uuid;
--> statement-breakpoint
UPDATE "social_profiles"
  SET "avatar_url" = null
  WHERE "avatar_media_asset_id" is null
    AND "avatar_url" is not null;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_profiles_avatar_media_asset_fk'
  ) THEN
    ALTER TABLE "social_profiles"
      ADD CONSTRAINT "social_profiles_avatar_media_asset_fk"
      FOREIGN KEY ("avatar_media_asset_id")
      REFERENCES "social_media_assets"("id")
      ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_profiles_avatar_media_asset_unique"
  ON "social_profiles" USING btree ("avatar_media_asset_id")
  WHERE "avatar_media_asset_id" is not null;
