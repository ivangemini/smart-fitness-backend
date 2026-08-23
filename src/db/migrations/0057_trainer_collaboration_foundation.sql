CREATE TABLE "trainer_relationships" (
  "id" uuid PRIMARY KEY NOT NULL,
  "client_user_id" uuid NOT NULL,
  "trainer_user_id" uuid NOT NULL,
  "status" varchar(16) DEFAULT 'invited' NOT NULL,
  "scopes" text[] NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "accepted_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "revoked_by_user_id" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "trainer_relationships_not_self_check" CHECK ("client_user_id" <> "trainer_user_id"),
  CONSTRAINT "trainer_relationships_status_check" CHECK ("status" in ('invited', 'active', 'revoked')),
  CONSTRAINT "trainer_relationships_scopes_check" CHECK (cardinality("scopes") > 0 and "scopes" <@ array['workout_history_summary','workout_templates','training_programs','progress_summary','recovery_summary']::text[]),
  CONSTRAINT "trainer_relationships_lifecycle_check" CHECK (("status" = 'invited' and "accepted_at" is null and "revoked_at" is null) or ("status" = 'active' and "accepted_at" is not null and "revoked_at" is null) or ("status" = 'revoked' and "revoked_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "trainer_relationship_events" (
  "id" uuid PRIMARY KEY NOT NULL,
  "relationship_id" uuid NOT NULL,
  "actor_user_id" uuid,
  "event_type" varchar(32) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "trainer_relationship_events_type_check" CHECK ("event_type" in ('invitation_created', 'invitation_accepted', 'relationship_revoked'))
);
--> statement-breakpoint
ALTER TABLE "trainer_relationships" ADD CONSTRAINT "trainer_relationships_client_user_id_users_id_fk" FOREIGN KEY ("client_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_relationships" ADD CONSTRAINT "trainer_relationships_trainer_user_id_users_id_fk" FOREIGN KEY ("trainer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_relationships" ADD CONSTRAINT "trainer_relationships_revoked_by_user_id_users_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_relationship_events" ADD CONSTRAINT "trainer_relationship_events_relationship_id_trainer_relationships_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."trainer_relationships"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_relationship_events" ADD CONSTRAINT "trainer_relationship_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "trainer_relationships_client_idx" ON "trainer_relationships" USING btree ("client_user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "trainer_relationships_trainer_idx" ON "trainer_relationships" USING btree ("trainer_user_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "trainer_relationships_open_pair_unique" ON "trainer_relationships" USING btree ("client_user_id", "trainer_user_id") WHERE "status" in ('invited', 'active');
--> statement-breakpoint
CREATE INDEX "trainer_relationship_events_relationship_idx" ON "trainer_relationship_events" USING btree ("relationship_id", "created_at");
