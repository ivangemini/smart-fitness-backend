ALTER TABLE "conflicts"
  ADD COLUMN IF NOT EXISTS "resolution_idempotency_key" varchar(255);
--> statement-breakpoint
ALTER TABLE "conflicts"
  ADD COLUMN IF NOT EXISTS "resolution_request_hash" varchar(64);
--> statement-breakpoint
ALTER TABLE "conflicts"
  ADD COLUMN IF NOT EXISTS "resolved_by_device_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "conflicts"
    ADD CONSTRAINT "conflicts_resolved_by_device_id_devices_id_fk"
    FOREIGN KEY ("resolved_by_device_id")
    REFERENCES "public"."devices"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "conflicts"
    ADD CONSTRAINT "conflicts_resolution_request_hash_check"
    CHECK (
      "resolution_request_hash" IS NULL
      OR "resolution_request_hash" ~ '^[0-9a-f]{64}$'
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "conflicts"
    ADD CONSTRAINT "conflicts_resolution_idempotency_pair_check"
    CHECK (
      ("resolution_idempotency_key" IS NULL AND "resolution_request_hash" IS NULL)
      OR
      ("resolution_idempotency_key" IS NOT NULL AND "resolution_request_hash" IS NOT NULL)
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "conflicts_resolution_idempotency_unique"
  ON "conflicts" USING btree
  ("user_id", "resolution_idempotency_key");
