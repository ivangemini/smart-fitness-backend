CREATE TABLE "trainer_proposals" (
  "id" uuid PRIMARY KEY NOT NULL,
  "relationship_id" uuid NOT NULL,
  "trainer_user_id" uuid NOT NULL,
  "client_user_id" uuid NOT NULL,
  "schema_version" integer DEFAULT 1 NOT NULL,
  "proposal_type" varchar(64) NOT NULL,
  "status" varchar(24) DEFAULT 'pending' NOT NULL,
  "target_type" varchar(64) NOT NULL,
  "target_id" uuid NOT NULL,
  "target_revision" bigint NOT NULL,
  "before_snapshot" jsonb NOT NULL,
  "patch" jsonb NOT NULL,
  "message" text,
  "idempotency_key" varchar(128) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "withdrawn_at" timestamp with time zone,
  CONSTRAINT "trainer_proposals_not_self_check" CHECK ("trainer_user_id" <> "client_user_id"),
  CONSTRAINT "trainer_proposals_schema_version_check" CHECK ("schema_version" = 1),
  CONSTRAINT "trainer_proposals_type_check" CHECK ("proposal_type" = 'workout_template_metadata_patch'),
  CONSTRAINT "trainer_proposals_target_type_check" CHECK ("target_type" = 'workout_template'),
  CONSTRAINT "trainer_proposals_status_check" CHECK ("status" in ('pending', 'withdrawn')),
  CONSTRAINT "trainer_proposals_target_revision_check" CHECK ("target_revision" > 0),
  CONSTRAINT "trainer_proposals_snapshot_object_check" CHECK (jsonb_typeof("before_snapshot") = 'object'),
  CONSTRAINT "trainer_proposals_patch_object_check" CHECK (jsonb_typeof("patch") = 'object'),
  CONSTRAINT "trainer_proposals_message_length_check" CHECK ("message" is null or char_length("message") between 1 and 2000),
  CONSTRAINT "trainer_proposals_withdrawn_state_check" CHECK (("status" = 'pending' and "withdrawn_at" is null) or ("status" = 'withdrawn' and "withdrawn_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD CONSTRAINT "trainer_proposals_relationship_id_trainer_relationships_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."trainer_relationships"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD CONSTRAINT "trainer_proposals_trainer_user_id_users_id_fk" FOREIGN KEY ("trainer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_proposals" ADD CONSTRAINT "trainer_proposals_client_user_id_users_id_fk" FOREIGN KEY ("client_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "trainer_proposals_relationship_trainer_idempotency_unique" ON "trainer_proposals" USING btree ("relationship_id", "trainer_user_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX "trainer_proposals_relationship_created_idx" ON "trainer_proposals" USING btree ("relationship_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX "trainer_proposals_client_created_idx" ON "trainer_proposals" USING btree ("client_user_id", "created_at");
