CREATE UNIQUE INDEX IF NOT EXISTS "sync_operations_user_id_idempotency_key_unique"
  ON "sync_operations" USING btree
  ("user_id", "idempotency_key");
--> statement-breakpoint
DROP INDEX IF EXISTS "sync_operations_idempotency_key_unique";
