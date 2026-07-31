ALTER TABLE "social_reports"
  ADD COLUMN IF NOT EXISTS "snapshot_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "social_reports"
  ADD COLUMN IF NOT EXISTS "target_snapshot" jsonb
  DEFAULT '{"schemaVersion":1,"targetType":"unavailable"}'::jsonb NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_reports_snapshot_version_check'
  ) THEN
    ALTER TABLE "social_reports"
      ADD CONSTRAINT "social_reports_snapshot_version_check"
      CHECK ("snapshot_version" = 1);
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_reports_target_snapshot_object_check'
  ) THEN
    ALTER TABLE "social_reports"
      ADD CONSTRAINT "social_reports_target_snapshot_object_check"
      CHECK (jsonb_typeof("target_snapshot") = 'object');
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_reports_target_snapshot_version_check'
  ) THEN
    ALTER TABLE "social_reports"
      ADD CONSTRAINT "social_reports_target_snapshot_version_check"
      CHECK (("target_snapshot" ->> 'schemaVersion') = '1');
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_reports_target_snapshot_type_check'
  ) THEN
    ALTER TABLE "social_reports"
      ADD CONSTRAINT "social_reports_target_snapshot_type_check"
      CHECK (
        ("target_snapshot" ->> 'targetType') = "target_type"
        OR ("target_snapshot" ->> 'targetType') = 'unavailable'
      );
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_reports_target_snapshot_size_check'
  ) THEN
    ALTER TABLE "social_reports"
      ADD CONSTRAINT "social_reports_target_snapshot_size_check"
      CHECK (octet_length("target_snapshot"::text) <= 262144);
  END IF;
END $$;
