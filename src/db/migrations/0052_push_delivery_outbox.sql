CREATE TABLE IF NOT EXISTS "push_delivery_outbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "device_id" varchar(160) NOT NULL,
  "idempotency_key" varchar(200) NOT NULL,
  "title" varchar(240) NOT NULL,
  "body" varchar(2000) NOT NULL,
  "destination" varchar(512),
  "status" varchar(16) DEFAULT 'pending' NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
  "claim_token" uuid,
  "claim_lease_expires_at" timestamp with time zone,
  "provider_message_id" varchar(256),
  "last_error_code" varchar(80),
  "delivered_at" timestamp with time zone,
  "terminal_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "push_delivery_outbox_status_check"
    CHECK ("status" in ('pending', 'retryable', 'claimed', 'delivered', 'terminal')),
  CONSTRAINT "push_delivery_outbox_attempt_check"
    CHECK ("attempt_count" between 0 and 100),
  CONSTRAINT "push_delivery_outbox_error_code_check"
    CHECK ("last_error_code" is null or "last_error_code" ~ '^[a-z0-9_]{1,80}$'),
  CONSTRAINT "push_delivery_outbox_lifecycle_check"
    CHECK (
      (
        "status" in ('pending', 'retryable')
        and "claim_token" is null
        and "claim_lease_expires_at" is null
        and "delivered_at" is null
        and "terminal_at" is null
      ) or (
        "status" = 'claimed'
        and "claim_token" is not null
        and "claim_lease_expires_at" is not null
        and "delivered_at" is null
        and "terminal_at" is null
      ) or (
        "status" = 'delivered'
        and "claim_token" is null
        and "claim_lease_expires_at" is null
        and "delivered_at" is not null
        and "terminal_at" is null
        and "last_error_code" is null
      ) or (
        "status" = 'terminal'
        and "claim_token" is null
        and "claim_lease_expires_at" is null
        and "delivered_at" is null
        and "terminal_at" is not null
      )
    )
);

DO $$ BEGIN
 ALTER TABLE "push_delivery_outbox"
 ADD CONSTRAINT "push_delivery_outbox_user_id_users_id_fk"
 FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
 ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "push_delivery_outbox_user_device_key_unique"
  ON "push_delivery_outbox" USING btree ("user_id", "device_id", "idempotency_key");
CREATE INDEX IF NOT EXISTS "push_delivery_outbox_claimable_idx"
  ON "push_delivery_outbox" USING btree ("status", "next_attempt_at", "id");
CREATE INDEX IF NOT EXISTS "push_delivery_outbox_lease_idx"
  ON "push_delivery_outbox" USING btree ("status", "claim_lease_expires_at", "id");
CREATE INDEX IF NOT EXISTS "push_delivery_outbox_user_created_idx"
  ON "push_delivery_outbox" USING btree ("user_id", "created_at", "id");
