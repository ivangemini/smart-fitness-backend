CREATE TABLE "knowledge_concepts" (
  "id" varchar(80) PRIMARY KEY NOT NULL,
  "category" varchar(32) NOT NULL,
  "editorial_label" varchar(160) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_concepts_id_check" CHECK ("knowledge_concepts"."id" ~ '^[a-z0-9_]+$'),
  CONSTRAINT "knowledge_concepts_category_check" CHECK ("knowledge_concepts"."category" in ('training', 'nutrition', 'physiology', 'recovery', 'body_composition', 'labs'))
);
--> statement-breakpoint
CREATE TABLE "knowledge_articles" (
  "id" uuid PRIMARY KEY NOT NULL,
  "slug" varchar(120) NOT NULL,
  "primary_concept_id" varchar(80) NOT NULL,
  "category" varchar(32) NOT NULL,
  "format" varchar(32) NOT NULL,
  "risk_tier" varchar(16) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_articles_slug_check" CHECK ("knowledge_articles"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "knowledge_articles_category_check" CHECK ("knowledge_articles"."category" in ('training', 'nutrition', 'physiology', 'recovery', 'body_composition', 'labs')),
  CONSTRAINT "knowledge_articles_format_check" CHECK ("knowledge_articles"."format" in ('quick_lesson', 'standard', 'deep_dive', 'practical_guide', 'reference')),
  CONSTRAINT "knowledge_articles_risk_tier_check" CHECK ("knowledge_articles"."risk_tier" in ('tier_1', 'tier_2', 'tier_3'))
);
--> statement-breakpoint
CREATE TABLE "knowledge_article_versions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "article_id" uuid NOT NULL,
  "locale" varchar(8) NOT NULL,
  "version" integer NOT NULL,
  "title" varchar(240) NOT NULL,
  "summary" varchar(800) NOT NULL,
  "body_markdown" text NOT NULL,
  "review_state" varchar(24) NOT NULL,
  "human_reviewed" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "published_at" timestamp with time zone,
  CONSTRAINT "knowledge_article_versions_locale_check" CHECK ("knowledge_article_versions"."locale" in ('en', 'ru')),
  CONSTRAINT "knowledge_article_versions_version_check" CHECK ("knowledge_article_versions"."version" > 0),
  CONSTRAINT "knowledge_article_versions_review_state_check" CHECK ("knowledge_article_versions"."review_state" in ('draft', 'review_ready', 'approved', 'rejected')),
  CONSTRAINT "knowledge_article_versions_published_state_check" CHECK ("knowledge_article_versions"."published_at" is null or "knowledge_article_versions"."review_state" = 'approved')
);
--> statement-breakpoint
CREATE TABLE "knowledge_article_version_concepts" (
  "article_version_id" uuid NOT NULL,
  "concept_id" varchar(80) NOT NULL,
  CONSTRAINT "knowledge_article_version_concepts_pk" PRIMARY KEY("article_version_id", "concept_id")
);
--> statement-breakpoint
CREATE TABLE "knowledge_sources" (
  "id" uuid PRIMARY KEY NOT NULL,
  "source_type" varchar(40) NOT NULL,
  "title" varchar(500) NOT NULL,
  "publisher" varchar(240) NOT NULL,
  "source_published_at" timestamp with time zone,
  "url" varchar(2000),
  "doi" varchar(200),
  "allowlisted" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_sources_type_check" CHECK ("knowledge_sources"."source_type" in ('systematic_review', 'meta_analysis', 'position_statement', 'guideline', 'randomized_trial', 'observational_study', 'narrative_review', 'other')),
  CONSTRAINT "knowledge_sources_locator_check" CHECK ("knowledge_sources"."url" is not null or "knowledge_sources"."doi" is not null)
);
--> statement-breakpoint
CREATE TABLE "knowledge_claims" (
  "id" uuid PRIMARY KEY NOT NULL,
  "article_version_id" uuid NOT NULL,
  "text" varchar(1200) NOT NULL,
  "evidence_strength" varchar(16) NOT NULL,
  "review_state" varchar(24) NOT NULL,
  "human_reviewed" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_claims_evidence_strength_check" CHECK ("knowledge_claims"."evidence_strength" in ('limited', 'moderate', 'strong')),
  CONSTRAINT "knowledge_claims_review_state_check" CHECK ("knowledge_claims"."review_state" in ('draft', 'review_ready', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "knowledge_claim_sources" (
  "claim_id" uuid NOT NULL,
  "source_id" uuid NOT NULL,
  CONSTRAINT "knowledge_claim_sources_pk" PRIMARY KEY("claim_id", "source_id")
);
--> statement-breakpoint
CREATE TABLE "knowledge_quiz_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "article_version_id" uuid NOT NULL,
  "question_type" varchar(24) NOT NULL,
  "question" varchar(1000) NOT NULL,
  "options" jsonb NOT NULL,
  "correct_option_id" varchar(16) NOT NULL,
  "review_state" varchar(24) NOT NULL,
  "human_reviewed" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_quiz_items_question_type_check" CHECK ("knowledge_quiz_items"."question_type" in ('recall', 'understanding', 'application', 'misconception')),
  CONSTRAINT "knowledge_quiz_items_review_state_check" CHECK ("knowledge_quiz_items"."review_state" in ('draft', 'review_ready', 'approved', 'rejected')),
  CONSTRAINT "knowledge_quiz_items_options_shape_check" CHECK (jsonb_typeof("knowledge_quiz_items"."options") = 'array' and jsonb_array_length("knowledge_quiz_items"."options") = 4)
);
--> statement-breakpoint
CREATE TABLE "knowledge_quiz_item_claims" (
  "quiz_item_id" uuid NOT NULL,
  "claim_id" uuid NOT NULL,
  CONSTRAINT "knowledge_quiz_item_claims_pk" PRIMARY KEY("quiz_item_id", "claim_id")
);
--> statement-breakpoint
CREATE TABLE "knowledge_quiz_item_concepts" (
  "quiz_item_id" uuid NOT NULL,
  "concept_id" varchar(80) NOT NULL,
  CONSTRAINT "knowledge_quiz_item_concepts_pk" PRIMARY KEY("quiz_item_id", "concept_id")
);
--> statement-breakpoint
ALTER TABLE "knowledge_articles" ADD CONSTRAINT "knowledge_articles_primary_concept_id_knowledge_concepts_id_fk" FOREIGN KEY ("primary_concept_id") REFERENCES "public"."knowledge_concepts"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_article_versions" ADD CONSTRAINT "knowledge_article_versions_article_id_knowledge_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."knowledge_articles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_article_version_concepts" ADD CONSTRAINT "knowledge_article_version_concepts_article_version_id_knowledge_article_versions_id_fk" FOREIGN KEY ("article_version_id") REFERENCES "public"."knowledge_article_versions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_article_version_concepts" ADD CONSTRAINT "knowledge_article_version_concepts_concept_id_knowledge_concepts_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."knowledge_concepts"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_claims" ADD CONSTRAINT "knowledge_claims_article_version_id_knowledge_article_versions_id_fk" FOREIGN KEY ("article_version_id") REFERENCES "public"."knowledge_article_versions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_claim_sources" ADD CONSTRAINT "knowledge_claim_sources_claim_id_knowledge_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."knowledge_claims"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_claim_sources" ADD CONSTRAINT "knowledge_claim_sources_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_quiz_items" ADD CONSTRAINT "knowledge_quiz_items_article_version_id_knowledge_article_versions_id_fk" FOREIGN KEY ("article_version_id") REFERENCES "public"."knowledge_article_versions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_quiz_item_claims" ADD CONSTRAINT "knowledge_quiz_item_claims_quiz_item_id_knowledge_quiz_items_id_fk" FOREIGN KEY ("quiz_item_id") REFERENCES "public"."knowledge_quiz_items"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_quiz_item_claims" ADD CONSTRAINT "knowledge_quiz_item_claims_claim_id_knowledge_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."knowledge_claims"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_quiz_item_concepts" ADD CONSTRAINT "knowledge_quiz_item_concepts_quiz_item_id_knowledge_quiz_items_id_fk" FOREIGN KEY ("quiz_item_id") REFERENCES "public"."knowledge_quiz_items"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_quiz_item_concepts" ADD CONSTRAINT "knowledge_quiz_item_concepts_concept_id_knowledge_concepts_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."knowledge_concepts"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_articles_slug_unique" ON "knowledge_articles" USING btree ("slug");
--> statement-breakpoint
CREATE INDEX "knowledge_articles_primary_concept_idx" ON "knowledge_articles" USING btree ("primary_concept_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_article_versions_article_locale_version_unique" ON "knowledge_article_versions" USING btree ("article_id", "locale", "version");
--> statement-breakpoint
CREATE INDEX "knowledge_article_versions_published_idx" ON "knowledge_article_versions" USING btree ("locale", "review_state", "published_at", "id");
--> statement-breakpoint
CREATE INDEX "knowledge_article_version_concepts_concept_idx" ON "knowledge_article_version_concepts" USING btree ("concept_id", "article_version_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_sources_doi_unique" ON "knowledge_sources" USING btree ("doi");
--> statement-breakpoint
CREATE INDEX "knowledge_sources_allowlisted_type_idx" ON "knowledge_sources" USING btree ("allowlisted", "source_type", "id");
--> statement-breakpoint
CREATE INDEX "knowledge_claims_article_version_idx" ON "knowledge_claims" USING btree ("article_version_id", "id");
--> statement-breakpoint
CREATE INDEX "knowledge_claim_sources_source_idx" ON "knowledge_claim_sources" USING btree ("source_id", "claim_id");
--> statement-breakpoint
CREATE INDEX "knowledge_quiz_items_article_version_idx" ON "knowledge_quiz_items" USING btree ("article_version_id", "id");
--> statement-breakpoint
CREATE INDEX "knowledge_quiz_item_claims_claim_idx" ON "knowledge_quiz_item_claims" USING btree ("claim_id", "quiz_item_id");
--> statement-breakpoint
CREATE INDEX "knowledge_quiz_item_concepts_concept_idx" ON "knowledge_quiz_item_concepts" USING btree ("concept_id", "quiz_item_id");
