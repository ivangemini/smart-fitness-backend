CREATE TABLE "lab_interpretation_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "document_id" uuid NOT NULL,
  "status" varchar(24) NOT NULL,
  "context_version" integer NOT NULL,
  "output_version" integer,
  "provider" varchar(80),
  "model" varchar(160),
  "finding_count" integer,
  "input_marker_count" integer NOT NULL,
  "previous_document_id" uuid,
  "latency_ms" integer,
  "input_tokens" integer,
  "output_tokens" integer,
  "error_code" varchar(80),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "completed_at" timestamp with time zone,
  CONSTRAINT "lab_interpretation_runs_status_check" CHECK ("status" in ('started', 'succeeded', 'failed')),
  CONSTRAINT "lab_interpretation_runs_context_version_check" CHECK ("context_version" > 0),
  CONSTRAINT "lab_interpretation_runs_output_version_check" CHECK ("output_version" is null or "output_version" > 0),
  CONSTRAINT "lab_interpretation_runs_finding_count_check" CHECK ("finding_count" is null or "finding_count" between 0 and 12),
  CONSTRAINT "lab_interpretation_runs_input_marker_count_check" CHECK ("input_marker_count" between 1 and 200),
  CONSTRAINT "lab_interpretation_runs_latency_check" CHECK ("latency_ms" is null or "latency_ms" >= 0),
  CONSTRAINT "lab_interpretation_runs_token_check" CHECK (("input_tokens" is null or "input_tokens" >= 0) and ("output_tokens" is null or "output_tokens" >= 0)),
  CONSTRAINT "lab_interpretation_runs_completion_check" CHECK (("status" = 'started' and "completed_at" is null) or ("status" <> 'started' and "completed_at" is not null))
);
ALTER TABLE "lab_interpretation_runs" ADD CONSTRAINT "lab_interpretation_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "lab_interpretation_runs" ADD CONSTRAINT "lab_interpretation_runs_document_owner_fk" FOREIGN KEY ("document_id", "user_id") REFERENCES "public"."lab_documents"("id", "user_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "lab_interpretation_runs" ADD CONSTRAINT "lab_interpretation_runs_previous_document_id_lab_documents_id_fk" FOREIGN KEY ("previous_document_id") REFERENCES "public"."lab_documents"("id") ON DELETE set null ON UPDATE no action;
CREATE INDEX "lab_interpretation_runs_owner_document_created_idx" ON "lab_interpretation_runs" USING btree ("user_id", "document_id", "created_at", "id");
CREATE INDEX "lab_interpretation_runs_status_created_idx" ON "lab_interpretation_runs" USING btree ("status", "created_at", "id");
