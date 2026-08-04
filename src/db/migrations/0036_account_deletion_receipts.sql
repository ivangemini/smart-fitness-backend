CREATE TABLE IF NOT EXISTS "account_deletion_receipts" (
  "request_id" uuid PRIMARY KEY NOT NULL,
  "owner_user_id" uuid,
  "status_secret_hash" varchar(64) NOT NULL,
  "status" varchar(32) DEFAULT 'pending' NOT NULL,
  "blocker_code" varchar(64),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "completed_at" timestamp with time zone,
  CONSTRAINT "account_deletion_receipts_status_check" CHECK (
    "status" in ('pending', 'blocked', 'deleting_database', 'completed')
  ),
  CONSTRAINT "account_deletion_receipts_blocker_check" CHECK (
    "blocker_code" is null
    or "blocker_code" in (
      'database_deletion_incomplete',
      'delivery_cleanup_incomplete',
      'legal_hold_active',
      'private_media_cleanup_incomplete',
      'server_cleanup_incomplete'
    )
  ),
  CONSTRAINT "account_deletion_receipts_owner_state_check" CHECK (
    (
      "status" = 'completed'
      and "owner_user_id" is null
      and "completed_at" is not null
    )
    or (
      "status" <> 'completed'
      and "owner_user_id" is not null
      and "completed_at" is null
    )
  ),
  CONSTRAINT "account_deletion_receipts_blocked_state_check" CHECK (
    ("status" = 'blocked' and "blocker_code" is not null)
    or ("status" <> 'blocked' and "blocker_code" is null)
  ),
  CONSTRAINT "account_deletion_receipts_expiry_check" CHECK (
    "expires_at" > "created_at"
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_deletion_receipts_owner_status_idx"
  ON "account_deletion_receipts" USING btree
  ("owner_user_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_deletion_receipts_expires_at_idx"
  ON "account_deletion_receipts" USING btree
  ("expires_at");
