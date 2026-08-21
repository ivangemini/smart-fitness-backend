CREATE TABLE "admin_role_assignments" (
  "user_id" uuid PRIMARY KEY NOT NULL,
  "role" varchar(24) NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "granted_by_user_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "admin_role_assignments_role_check" CHECK ("admin_role_assignments"."role" in ('owner', 'admin', 'moderator', 'support', 'editor'))
);
--> statement-breakpoint
ALTER TABLE "admin_role_assignments" ADD CONSTRAINT "admin_role_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "admin_role_assignments" ADD CONSTRAINT "admin_role_assignments_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "admin_role_assignments_role_active_idx" ON "admin_role_assignments" USING btree ("role", "active");
--> statement-breakpoint
CREATE TABLE "admin_audit_events" (
  "id" uuid PRIMARY KEY NOT NULL,
  "actor_user_id" uuid,
  "actor_role" varchar(24) NOT NULL,
  "action" varchar(100) NOT NULL,
  "target_type" varchar(64) NOT NULL,
  "target_id" varchar(128),
  "outcome" varchar(24) DEFAULT 'succeeded' NOT NULL,
  "request_id" varchar(128) NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "admin_audit_events_actor_role_check" CHECK ("admin_audit_events"."actor_role" in ('owner', 'admin', 'moderator', 'support', 'editor')),
  CONSTRAINT "admin_audit_events_action_check" CHECK ("admin_audit_events"."action" ~ '^[a-z][a-z0-9_.:-]{0,99}$'),
  CONSTRAINT "admin_audit_events_target_type_check" CHECK ("admin_audit_events"."target_type" ~ '^[a-z][a-z0-9_.:-]{0,63}$'),
  CONSTRAINT "admin_audit_events_outcome_check" CHECK ("admin_audit_events"."outcome" in ('succeeded', 'rejected', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "admin_audit_events" ADD CONSTRAINT "admin_audit_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "admin_audit_events_created_at_idx" ON "admin_audit_events" USING btree ("created_at", "id");
--> statement-breakpoint
CREATE INDEX "admin_audit_events_actor_idx" ON "admin_audit_events" USING btree ("actor_user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "admin_audit_events_action_idx" ON "admin_audit_events" USING btree ("action", "created_at");
--> statement-breakpoint
CREATE TABLE "admin_account_controls" (
  "user_id" uuid PRIMARY KEY NOT NULL,
  "suspended_at" timestamp with time zone,
  "suspended_by_user_id" uuid,
  "suspension_reason_code" varchar(64),
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "admin_account_controls_reason_code_check" CHECK ("admin_account_controls"."suspension_reason_code" is null or "admin_account_controls"."suspension_reason_code" ~ '^[a-z][a-z0-9_.:-]{0,63}$'),
  CONSTRAINT "admin_account_controls_suspension_shape_check" CHECK (("admin_account_controls"."suspended_at" is null and "admin_account_controls"."suspension_reason_code" is null) or ("admin_account_controls"."suspended_at" is not null and "admin_account_controls"."suspension_reason_code" is not null))
);
--> statement-breakpoint
ALTER TABLE "admin_account_controls" ADD CONSTRAINT "admin_account_controls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "admin_account_controls" ADD CONSTRAINT "admin_account_controls_suspended_by_user_id_users_id_fk" FOREIGN KEY ("suspended_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "admin_account_controls_suspended_at_idx" ON "admin_account_controls" USING btree ("suspended_at");
--> statement-breakpoint
CREATE TABLE "admin_feature_flags" (
  "key" varchar(120) PRIMARY KEY NOT NULL,
  "enabled" boolean DEFAULT false NOT NULL,
  "description" varchar(400),
  "updated_by_user_id" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "admin_feature_flags_key_check" CHECK ("admin_feature_flags"."key" ~ '^[a-z][a-z0-9_.-]{0,119}$')
);
--> statement-breakpoint
ALTER TABLE "admin_feature_flags" ADD CONSTRAINT "admin_feature_flags_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
