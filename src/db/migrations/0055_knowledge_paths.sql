CREATE TABLE "knowledge_paths" (
  "id" uuid PRIMARY KEY NOT NULL,
  "slug" varchar(120) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "knowledge_paths_slug_check" CHECK ("knowledge_paths"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_paths_slug_unique" ON "knowledge_paths" USING btree ("slug");
--> statement-breakpoint
CREATE TABLE "knowledge_path_versions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "path_id" uuid NOT NULL,
  "locale" varchar(8) NOT NULL,
  "version" integer NOT NULL,
  "title" varchar(240) NOT NULL,
  "summary" varchar(800) NOT NULL,
  "review_state" varchar(24) NOT NULL,
  "human_reviewed" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "published_at" timestamp with time zone,
  CONSTRAINT "knowledge_path_versions_locale_check" CHECK ("knowledge_path_versions"."locale" in ('en', 'ru')),
  CONSTRAINT "knowledge_path_versions_version_check" CHECK ("knowledge_path_versions"."version" > 0),
  CONSTRAINT "knowledge_path_versions_review_state_check" CHECK ("knowledge_path_versions"."review_state" in ('draft', 'review_ready', 'approved', 'rejected')),
  CONSTRAINT "knowledge_path_versions_published_state_check" CHECK ("knowledge_path_versions"."published_at" is null or ("knowledge_path_versions"."review_state" = 'approved' and "knowledge_path_versions"."human_reviewed" = true))
);
--> statement-breakpoint
ALTER TABLE "knowledge_path_versions" ADD CONSTRAINT "knowledge_path_versions_path_id_knowledge_paths_id_fk" FOREIGN KEY ("path_id") REFERENCES "public"."knowledge_paths"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_path_versions_path_locale_version_unique" ON "knowledge_path_versions" USING btree ("path_id", "locale", "version");
--> statement-breakpoint
CREATE INDEX "knowledge_path_versions_published_idx" ON "knowledge_path_versions" USING btree ("locale", "review_state", "published_at", "id");
--> statement-breakpoint
CREATE TABLE "knowledge_path_steps" (
  "path_version_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "article_id" uuid NOT NULL,
  "article_version_id" uuid NOT NULL,
  CONSTRAINT "knowledge_path_steps_pk" PRIMARY KEY("path_version_id", "position"),
  CONSTRAINT "knowledge_path_steps_position_check" CHECK ("knowledge_path_steps"."position" between 1 and 64)
);
--> statement-breakpoint
ALTER TABLE "knowledge_path_steps" ADD CONSTRAINT "knowledge_path_steps_path_version_id_knowledge_path_versions_id_fk" FOREIGN KEY ("path_version_id") REFERENCES "public"."knowledge_path_versions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_path_steps" ADD CONSTRAINT "knowledge_path_steps_article_id_knowledge_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."knowledge_articles"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knowledge_path_steps" ADD CONSTRAINT "knowledge_path_steps_article_version_id_knowledge_article_versions_id_fk" FOREIGN KEY ("article_version_id") REFERENCES "public"."knowledge_article_versions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_path_steps_version_article_version_unique" ON "knowledge_path_steps" USING btree ("path_version_id", "article_version_id");
--> statement-breakpoint
CREATE INDEX "knowledge_path_steps_article_idx" ON "knowledge_path_steps" USING btree ("article_id", "article_version_id");
