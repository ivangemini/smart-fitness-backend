# Coach reviews, proposals, and run history export projection

Status: P9-D provider-neutral source projection. Not composed by export preparation or any route.

## Scope

The source implementation covers the registered `coach_reviews_proposals_and_run_history` surface through:

- `src/repositories/data-access-export-coach-repository.ts`;
- domain-specific strict Coach result parsers;
- `src/privacy/data-access-export-coach-projection.ts`;
- focused unit and PostgreSQL tests.

It reads only the authenticated account owner's Coach runs and stage metadata. It does not activate the optional export route, assemble multiple surfaces, generate an archive, deliver data, or expose provider configuration.

## Ownership and snapshot boundary

The repository verifies an active owner and reads `coach_runs` plus `coach_agent_runs` inside one PostgreSQL read-only repeatable-read transaction. Run selection is owner-scoped. Stage rows are restricted to selected run IDs and independently checked against the authenticated owner.

Missing or deleted owners return no projection. A stage with an ownership mismatch fails closed. A concurrent run or stage write cannot split the exported history across different snapshots.

## Explicit allowlists

The projection may include:

- Coach domain and request type;
- run and stage terminal status and timestamps;
- stage sequence and bounded stage name;
- deterministic Strength totals and user-facing proposal sets without source identifiers;
- Nutrition completeness, averages, energy metrics, and proposed targets;
- Safety readiness, user-facing restrictions, load multiplier, and bounded issues;
- Combined review/proposal status, effective set count/tonnage, pending actions, and bounded issues;
- confirmation-required, applied, and automatic-application state;
- bounded rejection reason or failure code.

All nine current request types have explicit parsing:

- `session_review`;
- `next_workout_proposal`;
- `strength_strategy_proposal`;
- `nutrition_review`;
- `nutrition_target_proposal`;
- `nutrition_strategy_proposal`;
- `safety_recovery_review`;
- `combined_review`;
- `combined_proposal_review`.

## Explicit exclusions

The following are never serialized:

- run, stage, user, child-run, source-session, source-set, exercise, target, weight, entry, or limitation IDs;
- idempotency keys and revisions;
- raw `requestData`, `contextSnapshot`, `result`, `inputSnapshot`, `output`, or error details;
- policy-version maps, provider/model identifiers, token usage, prompts, hidden reasoning, raw provider payloads, or snapshot hashes;
- internal validation paths, actual/limit diagnostics, rationale codes, ownership metadata, or other users' data.

Failed runs expose only a bounded error code, not the raw error message or details. Structured proposal parsers reuse existing strict versioned schemas where available and then rebuild a smaller export DTO.

## Integrity and failure semantics

The source fails closed on:

- domain/request-type mismatch;
- result-kind or terminal-status mismatch;
- malformed structured metrics or proposals;
- non-terminal runs containing result/error payloads;
- invalid timestamps or impossible run/stage lifecycle state;
- duplicate or invalid stage sequence;
- stage ownership mismatch;
- malformed or unsupported current result shape.

Historical unsupported result shapes are not guessed or silently omitted. They block the projection until a reviewed parser or migration policy exists.

## Determinism and bounds

Runs are ordered by request time, creation time, and internal ID before identifiers are removed. Stages are ordered by run and sequence. The source fails closed rather than truncating above:

- 500 Coach runs;
- 5,000 Coach stages.

These are source safety bounds, not retention periods, legal response limits, pagination guarantees, or archive-size limits.

## Output contract

The pure projection emits schema version `1` and surface ID `coach_reviews_proposals_and_run_history`. Timestamps use ISO 8601 UTC strings. `automaticApplication` is always false.

## Evidence

Focused tests prove:

- explicit parsing for all nine request types;
- terminal and domain consistency;
- signed Nutrition target deltas;
- raw error/provider data exclusion;
- source/run/stage/child/target/exercise/limitation identifier exclusion;
- owner isolation and deleted-owner handling;
- stage ownership mismatch failure;
- both source bounds fail closed;
- run and stage reads share one repeatable-read snapshot;
- the projection ID remains aligned with the canonical candidate-export registry.

## Explicit non-activation

This slice does not invoke the projection from export preparation, compose or activate a route, create export audit/idempotency state, define multi-surface assembly, generate an archive, select a delivery provider, deploy code, access production or staging data, add mobile UI, or approve policy/legal wording.
