CREATE TABLE IF NOT EXISTS "social_moderation_actions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "report_id" uuid NOT NULL,
  "operator_id" varchar(80) NOT NULL,
  "action" varchar(32) NOT NULL,
  "from_status" varchar(32) NOT NULL,
  "to_status" varchar(32) NOT NULL,
  "reason_code" varchar(32) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_moderation_actions_report_id_social_reports_id_fk"
    FOREIGN KEY ("report_id") REFERENCES "public"."social_reports"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_moderation_actions_operator_check"
    CHECK ("operator_id" ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'),
  CONSTRAINT "social_moderation_actions_action_check"
    CHECK ("action" in ('claim', 'resolve_actioned', 'resolve_dismissed', 'reopen')),
  CONSTRAINT "social_moderation_actions_from_status_check"
    CHECK ("from_status" in ('received', 'reviewing', 'actioned', 'dismissed')),
  CONSTRAINT "social_moderation_actions_to_status_check"
    CHECK ("to_status" in ('received', 'reviewing', 'actioned', 'dismissed')),
  CONSTRAINT "social_moderation_actions_transition_check"
    CHECK ("from_status" <> "to_status"),
  CONSTRAINT "social_moderation_actions_reason_check"
    CHECK ("reason_code" in ('triage', 'policy_violation', 'no_violation', 'duplicate', 'insufficient_evidence', 'reopened', 'other'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_actions_report_created_idx"
  ON "social_moderation_actions" USING btree ("report_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_actions_operator_created_idx"
  ON "social_moderation_actions" USING btree ("operator_id", "created_at", "id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "prevent_social_moderation_action_mutation"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'social moderation actions are append-only'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'social moderation actions are append-only'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_moderation_actions_append_only" ON "social_moderation_actions";
--> statement-breakpoint
CREATE TRIGGER "social_moderation_actions_append_only"
BEFORE UPDATE OR DELETE ON "social_moderation_actions"
FOR EACH ROW EXECUTE FUNCTION "prevent_social_moderation_action_mutation"();
