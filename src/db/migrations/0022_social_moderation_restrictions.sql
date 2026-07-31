CREATE TABLE IF NOT EXISTS "social_moderation_restrictions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "target_type" varchar(32) NOT NULL,
  "target_user_id" uuid NOT NULL,
  "post_id" uuid,
  "comment_id" uuid,
  "source_report_id" uuid,
  "target_key" varchar(192) NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "hidden_by" varchar(80) NOT NULL,
  "hidden_reason" varchar(32) NOT NULL,
  "hidden_at" timestamp with time zone DEFAULT now() NOT NULL,
  "restored_by" varchar(80),
  "restore_reason" varchar(32),
  "restored_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_moderation_restrictions_target_user_id_users_id_fk"
    FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_moderation_restrictions_source_report_id_social_reports_id_fk"
    FOREIGN KEY ("source_report_id") REFERENCES "public"."social_reports"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "social_moderation_restrictions_target_type_check"
    CHECK ("target_type" in ('profile', 'workout_post', 'workout_comment')),
  CONSTRAINT "social_moderation_restrictions_target_shape_check"
    CHECK (
      ("target_type" = 'profile' and "post_id" is null and "comment_id" is null)
      or ("target_type" = 'workout_post' and "post_id" is not null and "comment_id" is null)
      or ("target_type" = 'workout_comment' and "post_id" is not null and "comment_id" is not null)
    ),
  CONSTRAINT "social_moderation_restrictions_operator_check"
    CHECK (
      "hidden_by" ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'
      and ("restored_by" is null or "restored_by" ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$')
    ),
  CONSTRAINT "social_moderation_restrictions_hidden_reason_check"
    CHECK ("hidden_reason" in ('policy_violation', 'urgent_safety', 'other')),
  CONSTRAINT "social_moderation_restrictions_restore_reason_check"
    CHECK ("restore_reason" is null or "restore_reason" in ('manual_restore', 'appeal_accepted', 'other')),
  CONSTRAINT "social_moderation_restrictions_target_key_check"
    CHECK (char_length(btrim("target_key")) between 1 and 192),
  CONSTRAINT "social_moderation_restrictions_state_check"
    CHECK (
      ("active" and "restored_by" is null and "restore_reason" is null and "restored_at" is null)
      or (
        not "active"
        and "restored_by" is not null
        and "restore_reason" is not null
        and "restored_at" is not null
      )
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_moderation_restrictions_target_key_unique"
  ON "social_moderation_restrictions" USING btree ("target_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_restrictions_active_user_idx"
  ON "social_moderation_restrictions" USING btree ("active", "target_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_restrictions_active_post_idx"
  ON "social_moderation_restrictions" USING btree ("active", "post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_restrictions_active_comment_idx"
  ON "social_moderation_restrictions" USING btree ("active", "comment_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_moderation_restriction_actions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "restriction_id" uuid NOT NULL,
  "source_report_id" uuid,
  "operator_id" varchar(80) NOT NULL,
  "action" varchar(32) NOT NULL,
  "reason_code" varchar(32) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "social_moderation_restriction_actions_restriction_id_fk"
    FOREIGN KEY ("restriction_id") REFERENCES "public"."social_moderation_restrictions"("id")
    ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "social_moderation_restriction_actions_source_report_id_fk"
    FOREIGN KEY ("source_report_id") REFERENCES "public"."social_reports"("id")
    ON DELETE set null ON UPDATE no action,
  CONSTRAINT "social_moderation_restriction_actions_operator_check"
    CHECK ("operator_id" ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,79}$'),
  CONSTRAINT "social_moderation_restriction_actions_action_check"
    CHECK ("action" in ('hide', 'restore')),
  CONSTRAINT "social_moderation_restriction_actions_reason_check"
    CHECK ("reason_code" in ('policy_violation', 'urgent_safety', 'manual_restore', 'appeal_accepted', 'other'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_restriction_actions_restriction_created_idx"
  ON "social_moderation_restriction_actions" USING btree ("restriction_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_moderation_restriction_actions_operator_created_idx"
  ON "social_moderation_restriction_actions" USING btree ("operator_id", "created_at", "id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "prevent_social_moderation_restriction_action_mutation"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF
      pg_trigger_depth() > 1
      AND OLD."source_report_id" IS NOT NULL
      AND NEW."source_report_id" IS NULL
      AND NEW."id" IS NOT DISTINCT FROM OLD."id"
      AND NEW."restriction_id" IS NOT DISTINCT FROM OLD."restriction_id"
      AND NEW."operator_id" IS NOT DISTINCT FROM OLD."operator_id"
      AND NEW."action" IS NOT DISTINCT FROM OLD."action"
      AND NEW."reason_code" IS NOT DISTINCT FROM OLD."reason_code"
      AND NEW."created_at" IS NOT DISTINCT FROM OLD."created_at"
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'social moderation restriction actions are append-only'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'social moderation restriction actions are append-only'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "social_moderation_restriction_actions_append_only"
  ON "social_moderation_restriction_actions";
--> statement-breakpoint
CREATE TRIGGER "social_moderation_restriction_actions_append_only"
BEFORE UPDATE OR DELETE ON "social_moderation_restriction_actions"
FOR EACH ROW EXECUTE FUNCTION "prevent_social_moderation_restriction_action_mutation"();
