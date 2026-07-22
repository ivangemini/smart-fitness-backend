CREATE TABLE IF NOT EXISTS "workout_session_exercises" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "workout_session_id" uuid NOT NULL,
  "exercise_id" varchar(160) NOT NULL,
  "exercise_name" varchar(200) NOT NULL,
  "exercise_order" integer NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "workout_session_exercises_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "workout_session_exercises_workout_session_id_workout_sessions_id_fk"
    FOREIGN KEY ("workout_session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE cascade
);

CREATE UNIQUE INDEX IF NOT EXISTS "workout_session_exercises_session_exercise_unique"
  ON "workout_session_exercises" ("workout_session_id", "exercise_id");
CREATE INDEX IF NOT EXISTS "workout_session_exercises_user_id_idx"
  ON "workout_session_exercises" ("user_id");
CREATE INDEX IF NOT EXISTS "workout_session_exercises_session_id_idx"
  ON "workout_session_exercises" ("workout_session_id");
CREATE INDEX IF NOT EXISTS "workout_session_exercises_exercise_id_idx"
  ON "workout_session_exercises" ("exercise_id");

CREATE TABLE IF NOT EXISTS "workout_sets" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "workout_session_id" uuid NOT NULL,
  "workout_session_exercise_id" uuid NOT NULL,
  "exercise_id" varchar(160) NOT NULL,
  "exercise_name" varchar(200) NOT NULL,
  "set_order" integer NOT NULL,
  "weight" double precision NOT NULL,
  "reps" integer NOT NULL,
  "completed" boolean NOT NULL DEFAULT true,
  "target_rpe" double precision,
  "actual_rpe" double precision,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "workout_sets_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
  CONSTRAINT "workout_sets_workout_session_id_workout_sessions_id_fk"
    FOREIGN KEY ("workout_session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE cascade,
  CONSTRAINT "workout_sets_workout_session_exercise_id_workout_session_exercises_id_fk"
    FOREIGN KEY ("workout_session_exercise_id") REFERENCES "public"."workout_session_exercises"("id") ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "workout_sets_user_id_idx" ON "workout_sets" ("user_id");
CREATE INDEX IF NOT EXISTS "workout_sets_session_id_idx" ON "workout_sets" ("workout_session_id");
CREATE INDEX IF NOT EXISTS "workout_sets_session_exercise_id_idx"
  ON "workout_sets" ("workout_session_exercise_id");
CREATE INDEX IF NOT EXISTS "workout_sets_exercise_id_idx" ON "workout_sets" ("exercise_id");
CREATE INDEX IF NOT EXISTS "workout_sets_actual_rpe_idx" ON "workout_sets" ("actual_rpe");
