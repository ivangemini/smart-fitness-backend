CREATE TABLE "knowledge_learning_states" (
  "user_id" uuid NOT NULL,
  "article_id" uuid NOT NULL,
  "article_version_id" uuid NOT NULL,
  "read_at" timestamp with time zone NOT NULL,
  "understood_at" timestamp with time zone,
  "understood_quiz_item_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "revision" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_learning_states_pk" PRIMARY KEY("user_id", "article_version_id"),
  CONSTRAINT "knowledge_learning_states_revision_check" CHECK ("knowledge_learning_states"."revision" > 0),
  CONSTRAINT "knowledge_learning_states_quiz_ids_shape_check" CHECK (jsonb_typeof("knowledge_learning_states"."understood_quiz_item_ids") = 'array'),
  CONSTRAINT "knowledge_learning_states_understood_evidence_check" CHECK (("knowledge_learning_states"."understood_at" is null and jsonb_array_length("knowledge_learning_states"."understood_quiz_item_ids") = 0) or ("knowledge_learning_states"."understood_at" is not null and jsonb_array_length("knowledge_learning_states"."understood_quiz_item_ids") > 0)),
  CONSTRAINT "knowledge_learning_states_timeline_check" CHECK ("knowledge_learning_states"."understood_at" is null or "knowledge_learning_states"."read_at" <= "knowledge_learning_states"."understood_at")
);
--> statement-breakpoint
ALTER TABLE "knowledge_learning_states" ADD CONSTRAINT "knowledge_learning_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_learning_states" ADD CONSTRAINT "knowledge_learning_states_article_id_knowledge_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."knowledge_articles"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_learning_states" ADD CONSTRAINT "knowledge_learning_states_article_version_id_knowledge_article_versions_id_fk" FOREIGN KEY ("article_version_id") REFERENCES "public"."knowledge_article_versions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "knowledge_learning_states_user_article_updated_idx" ON "knowledge_learning_states" USING btree ("user_id", "article_id", "updated_at");
