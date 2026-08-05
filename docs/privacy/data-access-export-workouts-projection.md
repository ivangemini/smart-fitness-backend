# Workouts, programs, and exercises export projection

Status: P9-D provider-neutral source projection. Not composed by export preparation or any route.

## Scope

The source implementation covers the registered `workouts_programs_and_exercises` surface through:

- `src/repositories/data-access-export-workouts-repository.ts`;
- `src/repositories/data-access-export-workouts-snapshot-parser.ts`;
- `src/privacy/data-access-export-workouts-projection.ts`;
- focused unit and PostgreSQL tests.

It reads only the authenticated account owner's active workout templates, completed or retained workout sessions with normalized exercises and sets, training programs, and custom exercises. It does not activate the optional export route, assemble multiple surfaces, generate an archive, or deliver data.

## Ownership and snapshot boundary

The repository verifies an active owner and reads all six registered workout tables inside one PostgreSQL read-only repeatable-read transaction:

- `workout_templates`;
- `workout_sessions`;
- `workout_session_exercises`;
- `workout_sets`;
- `training_programs`;
- `custom_exercises`.

Every root query includes the authenticated owner predicate and excludes tombstoned rows. Normalized exercises and sets are restricted to the already selected active owner sessions. Missing or deleted owners return no projection. A concurrent write cannot split the exported groups across different snapshots.

## Explicit allowlists

Workout-template output may include user-facing name, description, goal, difficulty, duration, cadence, exercises, prescribed loads/repetitions/RPE, bounded adjustment direction, Coach strategy, confirmation time, and record timestamps.

Workout-session output is rebuilt from normalized relational rows. It may include session times, duration, status, notes, ordered exercise names, ordered sets, weight, repetitions, completion state, target/actual RPE, and set timestamps.

Training-program output may include user-facing name, description, goal, difficulty, duration, active dates, cadence, weekday schedule, template names, notes, rest-day state, progression targets, and record timestamps.

Custom-exercise output may include user-facing names, muscle classification, aliases, equipment, movement patterns, difficulty, exercise type, instructions, tips, common mistakes, setup time, notes, source, favorite state, and record timestamps.

Internal row IDs, account/device ownership fields, revisions, tombstones, raw `templateData`, `sessionData`, `programData`, `exerciseData`, exercise/template relationship IDs, source-set IDs, Coach run IDs, source-session IDs, rationale codes, arbitrary metadata, and snapshot hashes are excluded before serialization.

JSON-backed templates, programs, and custom exercises are parsed with strict version-1 schemas. Unknown fields, duplicate template exercise IDs, broken prescription references, duplicate program-day IDs, and malformed records fail closed. Normalized session relationships, ordering, weights, repetitions, and RPE values are validated before projection.

## Determinism and bounds

All groups use deterministic chronological and user-facing ordering. The source fails closed rather than truncating above:

- 250 active workout templates;
- 1,000 active workout sessions;
- 5,000 normalized session exercises;
- 20,000 workout sets;
- 250 active training programs;
- 500 active custom exercises.

These are source safety bounds, not retention periods, legal response limits, or archive-size guarantees. Multi-surface maximum size, pagination, snapshot continuation, and delivery semantics remain unresolved.

## Output contract

The pure projection emits schema version `1` and surface ID `workouts_programs_and_exercises`. Timestamps use ISO 8601 UTC strings. User-entered values are preserved without exporting internal identifiers, raw synchronization state, provider payloads, or hidden reasoning.

## Evidence

Focused tests prove:

- strict allowlist parsing and exclusion of internal snapshot references;
- owner-scoped reads exclude another user's records;
- deleted owners and tombstones are excluded;
- normalized exercise/set inconsistencies fail closed;
- every source bound fails closed rather than truncating;
- all six table reads share one repeatable-read snapshot;
- the projection ID remains aligned with the canonical candidate-export registry.

## Explicit non-activation

This slice does not invoke the projection from export preparation, compose or activate a route, create export audit/idempotency state, define multi-surface assembly, generate an archive, select a delivery provider, deploy code, access production or staging data, add mobile UI, or approve policy/legal wording.
