CREATE TABLE IF NOT EXISTS "social_media_cleanup_operations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "asset_id" uuid NOT NULL,
  "target" varchar(32) NOT NULL,
  "status" varchar(16) DEFAULT 'pending' NOT NULL,
  "due_at" timestamp with time zone NOT NULL,
  "expected_state_version" integer NOT NULL,
  "claim_token" uuid,
  "claim_lease_expires_at" timestamp with time zone,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "last_error_code" varchar(80),
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_media_cleanup_operations_asset_id_social_media_assets_id_fk"
    FOREIGN KEY ("asset_id") REFERENCES "public"."social_media_assets"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_cleanup_operations_target_check"
    CHECK ("target" in ('private_origins', 'delivery_derivatives', 'metadata_tombstone')),
  CONSTRAINT "social_media_cleanup_operations_status_check"
    CHECK ("status" in ('pending', 'claimed', 'completed')),
  CONSTRAINT "social_media_cleanup_operations_state_version_check"
    CHECK ("expected_state_version" >= 1),
  CONSTRAINT "social_media_cleanup_operations_claim_check"
    CHECK ((
      "status" = 'claimed' AND "claim_token" IS NOT NULL
      AND "claim_lease_expires_at" IS NOT NULL AND "completed_at" IS NULL
    ) OR (
      "status" = 'pending' AND "claim_token" IS NULL
      AND "claim_lease_expires_at" IS NULL AND "completed_at" IS NULL
    ) OR (
      "status" = 'completed' AND "claim_token" IS NULL
      AND "claim_lease_expires_at" IS NULL AND "completed_at" IS NOT NULL
    )),
  CONSTRAINT "social_media_cleanup_operations_attempt_check"
    CHECK ("attempt_count" between 0 and 100),
  CONSTRAINT "social_media_cleanup_operations_error_check"
    CHECK ("last_error_code" IS NULL OR "last_error_code" ~ '^[A-Z0-9_]{3,80}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_media_cleanup_operations_asset_target_unique"
  ON "social_media_cleanup_operations" USING btree ("asset_id", "target");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_cleanup_operations_due_idx"
  ON "social_media_cleanup_operations" USING btree ("status", "due_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_cleanup_operations_lease_idx"
  ON "social_media_cleanup_operations" USING btree
  ("status", "claim_lease_expires_at", "id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_media_legal_holds" (
  "asset_id" uuid PRIMARY KEY NOT NULL,
  "reason_code" varchar(64) NOT NULL,
  "hold_until" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_media_legal_holds_asset_id_social_media_assets_id_fk"
    FOREIGN KEY ("asset_id") REFERENCES "public"."social_media_assets"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_legal_holds_reason_check"
    CHECK ("reason_code" ~ '^[a-z0-9_]{3,64}$'),
  CONSTRAINT "social_media_legal_holds_window_check"
    CHECK ("hold_until" > "created_at")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_legal_holds_expiry_idx"
  ON "social_media_legal_holds" USING btree ("hold_until", "asset_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_media_cleanup_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "operation_id" uuid NOT NULL,
  "asset_id" uuid NOT NULL,
  "target" varchar(32) NOT NULL,
  "event_type" varchar(32) NOT NULL,
  "state_version" integer NOT NULL,
  "attempt_count" integer NOT NULL,
  "error_code" varchar(80),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_media_cleanup_events_target_check"
    CHECK ("target" in ('private_origins', 'delivery_derivatives', 'metadata_tombstone')),
  CONSTRAINT "social_media_cleanup_events_type_check"
    CHECK ("event_type" in ('claimed', 'recovered', 'completed', 'failed', 'blocked_by_legal_hold', 'stale_state')),
  CONSTRAINT "social_media_cleanup_events_version_check"
    CHECK ("state_version" >= 1 AND "attempt_count" between 0 and 100),
  CONSTRAINT "social_media_cleanup_events_error_check"
    CHECK ("error_code" IS NULL OR "error_code" ~ '^[A-Z0-9_]{3,80}$')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_cleanup_events_asset_created_idx"
  ON "social_media_cleanup_events" USING btree ("asset_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_cleanup_events_operation_created_idx"
  ON "social_media_cleanup_events" USING btree
  ("operation_id", "created_at", "id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "protect_social_media_cleanup_event"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'social media cleanup events are immutable'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_media_cleanup_events_guard"
  ON "social_media_cleanup_events";
--> statement-breakpoint
CREATE TRIGGER "social_media_cleanup_events_guard"
BEFORE UPDATE OR DELETE ON "social_media_cleanup_events"
FOR EACH ROW EXECUTE FUNCTION "protect_social_media_cleanup_event"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "upsert_social_media_cleanup_operation"(
  p_asset_id uuid,
  p_target varchar,
  p_due_at timestamp with time zone,
  p_expected_state_version integer,
  p_now timestamp with time zone
)
RETURNS void AS $$
BEGIN
  INSERT INTO "social_media_cleanup_operations" (
    "asset_id", "target", "due_at", "expected_state_version", "updated_at"
  ) VALUES (
    p_asset_id, p_target, p_due_at, p_expected_state_version, p_now
  )
  ON CONFLICT ("asset_id", "target") DO UPDATE SET
    "due_at" = EXCLUDED."due_at",
    "expected_state_version" = EXCLUDED."expected_state_version",
    "status" = CASE
      WHEN "social_media_cleanup_operations"."completed_at" IS NULL
        THEN 'pending'
      ELSE "social_media_cleanup_operations"."status"
    END,
    "claim_token" = CASE
      WHEN "social_media_cleanup_operations"."completed_at" IS NULL
        THEN NULL
      ELSE "social_media_cleanup_operations"."claim_token"
    END,
    "claim_lease_expires_at" = CASE
      WHEN "social_media_cleanup_operations"."completed_at" IS NULL
        THEN NULL
      ELSE "social_media_cleanup_operations"."claim_lease_expires_at"
    END,
    "last_error_code" = CASE
      WHEN "social_media_cleanup_operations"."completed_at" IS NULL
        THEN NULL
      ELSE "social_media_cleanup_operations"."last_error_code"
    END,
    "updated_at" = p_now
  WHERE "social_media_cleanup_operations"."completed_at" IS NULL
    AND (
      "social_media_cleanup_operations"."due_at" IS DISTINCT FROM EXCLUDED."due_at"
      OR "social_media_cleanup_operations"."expected_state_version"
        IS DISTINCT FROM EXCLUDED."expected_state_version"
    );
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "sync_social_media_cleanup_operations"()
RETURNS trigger AS $$
DECLARE
  private_due timestamp with time zone;
BEGIN
  private_due := NULL;
  IF NEW."state" = 'upload_pending' THEN
    private_due := NEW."upload_expires_at";
  ELSIF NEW."state" = 'review_required' AND NEW."review_required_at" IS NOT NULL THEN
    private_due := NEW."review_required_at" + interval '30 days';
  ELSIF NEW."state" = 'rejected' THEN
    private_due := NEW."retention_until";
  ELSIF NEW."state" = 'failed' AND NEW."failed_at" IS NOT NULL THEN
    private_due := coalesce(
      NEW."retention_until", NEW."failed_at" + interval '1 day'
    );
  ELSIF NEW."state" = 'approved' AND NEW."approved_at" IS NOT NULL THEN
    private_due := NEW."approved_at" + interval '1 day';
  ELSIF NEW."state" = 'deleted' AND NEW."deleted_at" IS NOT NULL THEN
    private_due := NEW."deleted_at";
  END IF;

  IF private_due IS NOT NULL THEN
    PERFORM "upsert_social_media_cleanup_operation"(
      NEW."id", 'private_origins', private_due,
      NEW."state_version", greatest(NEW."updated_at", NEW."last_transition_at")
    );
  ELSE
    DELETE FROM "social_media_cleanup_operations"
    WHERE "asset_id" = NEW."id" AND "target" = 'private_origins'
      AND "completed_at" IS NULL;
  END IF;

  IF NEW."state" = 'deleted' AND NEW."deleted_at" IS NOT NULL
     AND NEW."delivery_started_at" IS NOT NULL THEN
    PERFORM "upsert_social_media_cleanup_operation"(
      NEW."id", 'delivery_derivatives', NEW."deleted_at",
      NEW."state_version", greatest(NEW."updated_at", NEW."last_transition_at")
    );
  ELSE
    DELETE FROM "social_media_cleanup_operations"
    WHERE "asset_id" = NEW."id" AND "target" = 'delivery_derivatives'
      AND "completed_at" IS NULL;
  END IF;

  IF NEW."state" = 'deleted' AND NEW."deleted_at" IS NOT NULL THEN
    PERFORM "upsert_social_media_cleanup_operation"(
      NEW."id", 'metadata_tombstone', NEW."deleted_at" + interval '30 days',
      NEW."state_version", greatest(NEW."updated_at", NEW."last_transition_at")
    );
  ELSE
    DELETE FROM "social_media_cleanup_operations"
    WHERE "asset_id" = NEW."id" AND "target" = 'metadata_tombstone'
      AND "completed_at" IS NULL;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_media_assets_cleanup_operations_sync"
  ON "social_media_assets";
--> statement-breakpoint
CREATE TRIGGER "social_media_assets_cleanup_operations_sync"
AFTER INSERT OR UPDATE ON "social_media_assets"
FOR EACH ROW EXECUTE FUNCTION "sync_social_media_cleanup_operations"();
--> statement-breakpoint
INSERT INTO "social_media_cleanup_operations" (
  "asset_id", "target", "due_at", "expected_state_version", "updated_at"
)
SELECT
  "id",
  'private_origins',
  CASE
    WHEN "state" = 'upload_pending' THEN "upload_expires_at"
    WHEN "state" = 'review_required' THEN "review_required_at" + interval '30 days'
    WHEN "state" = 'rejected' THEN "retention_until"
    WHEN "state" = 'failed' THEN coalesce(
      "retention_until", "failed_at" + interval '1 day'
    )
    WHEN "state" = 'approved' THEN "approved_at" + interval '1 day'
    WHEN "state" = 'deleted' THEN "deleted_at"
  END,
  "state_version",
  greatest("updated_at", "last_transition_at")
FROM "social_media_assets"
WHERE (
  "state" = 'upload_pending' AND "upload_expires_at" IS NOT NULL
) OR (
  "state" = 'review_required' AND "review_required_at" IS NOT NULL
) OR (
  "state" = 'rejected' AND "retention_until" IS NOT NULL
) OR (
  "state" = 'failed' AND "failed_at" IS NOT NULL
) OR (
  "state" = 'approved' AND "approved_at" IS NOT NULL
) OR (
  "state" = 'deleted' AND "deleted_at" IS NOT NULL
)
ON CONFLICT ("asset_id", "target") DO NOTHING;
--> statement-breakpoint
INSERT INTO "social_media_cleanup_operations" (
  "asset_id", "target", "due_at", "expected_state_version", "updated_at"
)
SELECT
  "id", 'delivery_derivatives', "deleted_at", "state_version",
  greatest("updated_at", "last_transition_at")
FROM "social_media_assets"
WHERE "state" = 'deleted' AND "deleted_at" IS NOT NULL
  AND "delivery_started_at" IS NOT NULL
ON CONFLICT ("asset_id", "target") DO NOTHING;
--> statement-breakpoint
INSERT INTO "social_media_cleanup_operations" (
  "asset_id", "target", "due_at", "expected_state_version", "updated_at"
)
SELECT
  "id", 'metadata_tombstone', "deleted_at" + interval '30 days',
  "state_version", greatest("updated_at", "last_transition_at")
FROM "social_media_assets"
WHERE "state" = 'deleted' AND "deleted_at" IS NOT NULL
ON CONFLICT ("asset_id", "target") DO NOTHING;
