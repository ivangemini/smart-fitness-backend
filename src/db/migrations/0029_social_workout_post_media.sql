-- Social S7.6 one-image workout post binding.
ALTER TABLE "social_workout_posts"
  ADD COLUMN IF NOT EXISTS "media_asset_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_workout_posts_media_asset_fk'
  ) THEN
    ALTER TABLE "social_workout_posts"
      ADD CONSTRAINT "social_workout_posts_media_asset_fk"
      FOREIGN KEY ("media_asset_id")
      REFERENCES "social_media_assets"("id")
      ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_workout_posts_media_asset_unique"
  ON "social_workout_posts" USING btree ("media_asset_id")
  WHERE "media_asset_id" is not null;
