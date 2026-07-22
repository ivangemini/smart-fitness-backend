CREATE TABLE IF NOT EXISTS "coach_runs" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "domain" varchar(32) NOT NULL,
  "request_type" varchar(64) NOT NULL,
  "status" varchar(32) NOT NULL,
  "idempotency_key" varchar(200),
  "request_data" jsonb NOT NULL,
  "context_snapshot" jsonb,
  "result" jsonb,
  "error" jsonb,
  "policy_versions" jsonb NOT NULL,
  "requested_at" timestamp with time zone NOT NULL DEFAULT now(),
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "coach_runs_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "coach_runs_user_id_idx" ON "coach_runs" ("user_id");
CREATE INDEX IF NOT EXISTS "coach_runs_status_idx" ON "coach_runs" ("status");
CREATE INDEX IF NOT EXISTS "coach_runs_created_at_idx" ON "coach_runs" ("created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "coach_runs_user_idempotency_unique"
  ON "coach_runs" ("user_id", "idempotency_key");

CREATE TABLE IF NOT EXISTS "coach_agent_runs" (
  "id" uuid PRIMARY KEY NOT NULL,
  "coach_run_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "sequence" integer NOT NULL,
  "agent_name" varchar(96) NOT NULL,
  "status" varchar(32) NOT NULL,
  "policy_version" varchar(96),
  "input_snapshot" jsonb NOT NULL,
  "output" jsonb,
  "error" jsonb,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "coach_agent_runs_coach_run_id_coach_runs_id_fk"
    FOREIGN KEY ("coach_run_id") REFERENCES "public"."coach_runs"("id") ON DELETE cascade,
  CONSTRAINT "coach_agent_runs_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade
);

CREATE UNIQUE INDEX IF NOT EXISTS "coach_agent_runs_run_sequence_unique"
  ON "coach_agent_runs" ("coach_run_id", "sequence");
CREATE INDEX IF NOT EXISTS "coach_agent_runs_user_id_idx" ON "coach_agent_runs" ("user_id");
CREATE INDEX IF NOT EXISTS "coach_agent_runs_run_id_idx" ON "coach_agent_runs" ("coach_run_id");
CREATE INDEX IF NOT EXISTS "coach_agent_runs_status_idx" ON "coach_agent_runs" ("status");
