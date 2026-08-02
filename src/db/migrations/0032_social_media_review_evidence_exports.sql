CREATE TABLE IF NOT EXISTS "social_media_review_evidence_exports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "asset_id" uuid NOT NULL,
  "operator_id" varchar(80) NOT NULL,
  "state_version" integer NOT NULL,
  "sha256" char(64) NOT NULL,
  "content_length" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_media_review_evidence_exports_asset_id_social_media_assets_id_fk"
    FOREIGN KEY ("asset_id") REFERENCES "public"."social_media_assets"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_media_review_evidence_exports_operator_check"
    CHECK ("operator_id" ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'),
  CONSTRAINT "social_media_review_evidence_exports_state_version_check"
    CHECK ("state_version" >= 1),
  CONSTRAINT "social_media_review_evidence_exports_sha256_check"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "social_media_review_evidence_exports_content_length_check"
    CHECK ("content_length" between 1 and 8388608)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_media_review_evidence_exports_asset_created_idx"
  ON "social_media_review_evidence_exports" USING btree
  ("asset_id", "created_at", "id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "protect_social_media_review_evidence_export"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'social media review evidence exports are immutable'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'social media review evidence exports are retained with the asset'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_media_review_evidence_exports_guard"
  ON "social_media_review_evidence_exports";
--> statement-breakpoint
CREATE TRIGGER "social_media_review_evidence_exports_guard"
BEFORE UPDATE OR DELETE ON "social_media_review_evidence_exports"
FOR EACH ROW EXECUTE FUNCTION "protect_social_media_review_evidence_export"();
