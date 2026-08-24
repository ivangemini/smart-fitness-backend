CREATE TABLE "trainer_comments" (
  "id" uuid PRIMARY KEY NOT NULL,
  "relationship_id" uuid NOT NULL,
  "trainer_user_id" uuid NOT NULL,
  "client_user_id" uuid NOT NULL,
  "schema_version" integer DEFAULT 1 NOT NULL,
  "body" text NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "trainer_comments_not_self_check" CHECK ("trainer_user_id" <> "client_user_id"),
  CONSTRAINT "trainer_comments_schema_version_check" CHECK ("schema_version" = 1),
  CONSTRAINT "trainer_comments_body_length_check" CHECK (char_length("body") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "trainer_comments" ADD CONSTRAINT "trainer_comments_relationship_id_trainer_relationships_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."trainer_relationships"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_comments" ADD CONSTRAINT "trainer_comments_trainer_user_id_users_id_fk" FOREIGN KEY ("trainer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "trainer_comments" ADD CONSTRAINT "trainer_comments_client_user_id_users_id_fk" FOREIGN KEY ("client_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "trainer_comments_relationship_trainer_idempotency_unique" ON "trainer_comments" USING btree ("relationship_id", "trainer_user_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX "trainer_comments_relationship_created_idx" ON "trainer_comments" USING btree ("relationship_id", "created_at", "id");
--> statement-breakpoint
CREATE INDEX "trainer_comments_client_created_idx" ON "trainer_comments" USING btree ("client_user_id", "created_at");
