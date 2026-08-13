CREATE TABLE "lab_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "status" varchar(32) DEFAULT 'pending_upload' NOT NULL,
  "original_file_name" varchar(255) NOT NULL,
  "media_type" varchar(64) NOT NULL,
  "declared_byte_size" integer NOT NULL,
  "object_key" varchar(512) NOT NULL,
  "upload_expires_at" timestamp with time zone,
  "uploaded_at" timestamp with time zone,
  "collected_at" timestamp with time zone,
  "page_count" integer,
  "failure_code" varchar(80),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "confirmed_at" timestamp with time zone,
  CONSTRAINT "lab_documents_status_check" CHECK ("status" in ('pending_upload', 'uploaded', 'processing', 'review_required', 'confirmed', 'failed')),
  CONSTRAINT "lab_documents_media_type_check" CHECK ("media_type" in ('application/pdf', 'image/jpeg', 'image/png', 'image/heic')),
  CONSTRAINT "lab_documents_declared_byte_size_check" CHECK ("declared_byte_size" between 1 and 26214400),
  CONSTRAINT "lab_documents_object_key_check" CHECK ("object_key" like 'private/labs/v1/%'),
  CONSTRAINT "lab_documents_page_count_check" CHECK ("page_count" is null or "page_count" > 0),
  CONSTRAINT "lab_documents_confirmed_at_check" CHECK (("status" = 'confirmed' and "confirmed_at" is not null) or ("status" <> 'confirmed' and "confirmed_at" is null))
);
ALTER TABLE "lab_documents" ADD CONSTRAINT "lab_documents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "lab_documents_object_key_unique" ON "lab_documents" USING btree ("object_key");
CREATE UNIQUE INDEX "lab_documents_id_user_unique" ON "lab_documents" USING btree ("id", "user_id");
CREATE INDEX "lab_documents_owner_created_idx" ON "lab_documents" USING btree ("user_id", "created_at", "id");
CREATE INDEX "lab_documents_owner_status_idx" ON "lab_documents" USING btree ("user_id", "status", "id");

CREATE TABLE "lab_result_drafts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "document_id" uuid NOT NULL,
  "source_index" integer NOT NULL,
  "source_label" varchar(200) NOT NULL,
  "source_value" double precision NOT NULL,
  "source_unit" varchar(64) NOT NULL,
  "source_reference_text" varchar(400),
  "reference_low" double precision,
  "reference_high" double precision,
  "reference_unit" varchar(64),
  "marker_confidence" real NOT NULL,
  "value_confidence" real NOT NULL,
  "unit_confidence" real NOT NULL,
  "reference_interval_confidence" real,
  "normalized_marker_id" varchar(128),
  "normalized_value" double precision,
  "normalized_unit" varchar(64),
  "semantic_state" varchar(40) DEFAULT 'unknown' NOT NULL,
  "review_state" varchar(24) DEFAULT 'unreviewed' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "lab_result_drafts_source_index_check" CHECK ("source_index" >= 0),
  CONSTRAINT "lab_result_drafts_semantic_state_check" CHECK ("semantic_state" in ('unknown', 'in_range', 'borderline', 'out_of_range', 'significantly_out_of_range')),
  CONSTRAINT "lab_result_drafts_review_state_check" CHECK ("review_state" in ('unreviewed', 'accepted', 'corrected', 'excluded')),
  CONSTRAINT "lab_result_drafts_confidence_check" CHECK ("marker_confidence" between 0 and 1 and "value_confidence" between 0 and 1 and "unit_confidence" between 0 and 1 and ("reference_interval_confidence" is null or "reference_interval_confidence" between 0 and 1)),
  CONSTRAINT "lab_result_drafts_reference_range_check" CHECK ("reference_low" is null or "reference_high" is null or "reference_low" <= "reference_high"),
  CONSTRAINT "lab_result_drafts_normalized_shape_check" CHECK (("normalized_marker_id" is null and "normalized_value" is null and "normalized_unit" is null) or ("normalized_marker_id" is not null and "normalized_value" is not null and "normalized_unit" is not null))
);
ALTER TABLE "lab_result_drafts" ADD CONSTRAINT "lab_result_drafts_document_id_lab_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."lab_documents"("id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "lab_result_drafts_document_source_unique" ON "lab_result_drafts" USING btree ("document_id", "source_index");
CREATE UNIQUE INDEX "lab_result_drafts_id_document_unique" ON "lab_result_drafts" USING btree ("id", "document_id");
CREATE INDEX "lab_result_drafts_document_review_idx" ON "lab_result_drafts" USING btree ("document_id", "review_state", "source_index");

CREATE TABLE "lab_results" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "document_id" uuid NOT NULL,
  "source_draft_id" uuid NOT NULL,
  "marker_id" varchar(128) NOT NULL,
  "value" double precision NOT NULL,
  "unit" varchar(64) NOT NULL,
  "source_value" double precision NOT NULL,
  "source_unit" varchar(64) NOT NULL,
  "reference_low" double precision,
  "reference_high" double precision,
  "reference_unit" varchar(64),
  "semantic_state" varchar(40) NOT NULL,
  "collected_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "lab_results_semantic_state_check" CHECK ("semantic_state" in ('unknown', 'in_range', 'borderline', 'out_of_range', 'significantly_out_of_range')),
  CONSTRAINT "lab_results_reference_range_check" CHECK ("reference_low" is null or "reference_high" is null or "reference_low" <= "reference_high")
);
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_document_owner_fk" FOREIGN KEY ("document_id", "user_id") REFERENCES "public"."lab_documents"("id", "user_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_source_draft_document_fk" FOREIGN KEY ("source_draft_id", "document_id") REFERENCES "public"."lab_result_drafts"("id", "document_id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "lab_results_source_draft_unique" ON "lab_results" USING btree ("source_draft_id");
CREATE INDEX "lab_results_owner_marker_collected_idx" ON "lab_results" USING btree ("user_id", "marker_id", "collected_at", "id");
CREATE INDEX "lab_results_document_idx" ON "lab_results" USING btree ("document_id", "marker_id", "id");

CREATE TABLE "lab_processing_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "document_id" uuid NOT NULL,
  "kind" varchar(24) NOT NULL,
  "status" varchar(24) DEFAULT 'queued' NOT NULL,
  "attempt" integer DEFAULT 0 NOT NULL,
  "available_at" timestamp with time zone DEFAULT now() NOT NULL,
  "locked_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "error_code" varchar(80),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "lab_processing_jobs_kind_check" CHECK ("kind" in ('extract', 'interpret')),
  CONSTRAINT "lab_processing_jobs_status_check" CHECK ("status" in ('queued', 'running', 'succeeded', 'failed')),
  CONSTRAINT "lab_processing_jobs_attempt_check" CHECK ("attempt" >= 0)
);
ALTER TABLE "lab_processing_jobs" ADD CONSTRAINT "lab_processing_jobs_document_id_lab_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."lab_documents"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "lab_processing_jobs_queue_idx" ON "lab_processing_jobs" USING btree ("status", "available_at", "created_at", "id");
CREATE INDEX "lab_processing_jobs_document_idx" ON "lab_processing_jobs" USING btree ("document_id", "created_at", "id");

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
ALTER TABLE "lab_interpretation_runs" ADD CONSTRAINT "lab_interpretation_runs_previous_document_owner_fk" FOREIGN KEY ("previous_document_id", "user_id") REFERENCES "public"."lab_documents"("id", "user_id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "lab_interpretation_runs_owner_document_created_idx" ON "lab_interpretation_runs" USING btree ("user_id", "document_id", "created_at", "id");
CREATE INDEX "lab_interpretation_runs_status_created_idx" ON "lab_interpretation_runs" USING btree ("status", "created_at", "id");
