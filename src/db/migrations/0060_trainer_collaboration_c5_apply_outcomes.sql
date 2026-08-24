ALTER TABLE "trainer_proposals" ADD COLUMN "resolved_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD COLUMN "applied_revision" bigint;
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD COLUMN "applied_sync_operation_id" uuid;
--> statement-breakpoint
ALTER TABLE "trainer_proposals" DROP CONSTRAINT "trainer_proposals_status_check";
--> statement-breakpoint
ALTER TABLE "trainer_proposals" DROP CONSTRAINT "trainer_proposals_withdrawn_state_check";
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD CONSTRAINT "trainer_proposals_status_check" CHECK ("status" in ('pending', 'withdrawn', 'applied', 'rejected'));
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD CONSTRAINT "trainer_proposals_applied_revision_check" CHECK ("applied_revision" is null or "applied_revision" > 0);
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD CONSTRAINT "trainer_proposals_lifecycle_state_check" CHECK (
  ("status" = 'pending' and "withdrawn_at" is null and "resolved_at" is null and "applied_revision" is null and "applied_sync_operation_id" is null)
  or ("status" = 'withdrawn' and "withdrawn_at" is not null and "resolved_at" is null and "applied_revision" is null and "applied_sync_operation_id" is null)
  or ("status" = 'rejected' and "withdrawn_at" is null and "resolved_at" is not null and "applied_revision" is null and "applied_sync_operation_id" is null)
  or ("status" = 'applied' and "withdrawn_at" is null and "resolved_at" is not null and "applied_revision" is not null and "applied_sync_operation_id" is not null)
);
