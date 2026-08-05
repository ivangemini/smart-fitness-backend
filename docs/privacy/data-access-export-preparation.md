# Data access export preparation boundary

Status: P9-D provider-neutral source preparation.

The executable source contract is:

- `src/privacy/data-access-export-preparation.ts`;
- `tests/data-access-export-preparation.test.ts`.

This boundary prepares future authenticated data-access exports without generating an archive or selecting a delivery provider. It does not make a legal determination about access rights, response deadlines, required export scope, or regional applicability.

## Current source result

Every valid request remains `blocked`.

The source provides:

- a strict versioned `json_v1` request shape;
- a closed set of selectable export surfaces;
- exact mapping from every inventoried PostgreSQL table to one export policy;
- explicit `candidate_export`, `notice_only`, `excluded_secret`, and `not_account_scoped` dispositions;
- same-invocation current-password re-verification through an injected verifier;
- no reusable authorization token or persisted password proof;
- a separately implemented durable multi-instance attempt limiter for optional route composition;
- six separately implemented ownership-safe repeatable-read projections;
- bounded internal issue codes for unresolved implementation and policy work.

The six implemented source projections are:

- `profile_and_account_metadata`;
- `progress_measurements_and_weight`;
- `limitations_recovery_and_safety_context`;
- `nutrition_and_meal_data`;
- `workouts_programs_and_exercises`;
- `coach_reviews_proposals_and_run_history`.

The preparation service does not invoke these projections. No multi-surface assembly path exists.

The preparation service also does not provide:

- export job persistence;
- audit or idempotency records;
- downloadable files;
- email, object-storage, or other delivery;
- expiry or revocation of delivered material;
- mobile-local data transformation;
- public privacy copy.

The optional route, durable limiter, and implemented projections remain separate injectable/source boundaries. Default `createApp()` does not compose them, so no production endpoint is enabled.

## Request contract

The structural request contains exactly:

- `schemaVersion: 1`;
- `format: json_v1`;
- a non-empty duplicate-free array of registered `surfaceIds`.

Unknown keys, versions, formats, surfaces, duplicates, and empty requests fail closed before password verification.

The password and authenticated user identity are separate service inputs. They are never returned in the preparation result.

## Identity re-verification

A future route must authenticate the session first and derive user identity only from that session. The preparation service then requires the current password in the same invocation.

The verifier receives only:

- authenticated `userId`;
- current password supplied for this request.

The result exposes only whether re-verification succeeded and a bounded rejection state when it failed or was unavailable. The preparation result explicitly sets `reusableAuthorization: false`.

The source does not create a bearer token, signed export capability, reusable password-verification receipt, database record containing the password, or later authentication bypass.

## Table mapping

Every table in `BACKEND_DATA_INVENTORY` is covered exactly once.

### Candidate export

Candidate tables include bounded user-facing data from:

- account and profile metadata;
- weight and typed measurements;
- limitations and recovery check-ins;
- workouts, sets, templates, programs, and custom exercises;
- nutrition diary, targets, meal templates, and account-scoped library items;
- structured Coach reviews, proposals, and run history;
- user-owned Social profile, relationships, and authored activity records.

`candidate_export` means only that a reviewed field-level adapter may include user-facing values. It does not authorize direct `SELECT *`, raw row serialization, or release of internal identifiers.

### Implemented profile and account projection

`profile_and_account_metadata` covers allowlisted values from the authenticated owner's active `users`, `devices`, and `fitness_profiles` rows.

It uses explicit columns, deterministic device ordering, a fail-closed 50-device bound, and one read-only repeatable-read transaction. IDs, password hashes, session/token data, revisions, sync ownership metadata, `lastSeenAt`, deleted rows, and other users are excluded.

Evidence: `docs/privacy/data-access-export-profile-projection.md`.

### Implemented progress projection

`progress_measurements_and_weight` covers active `weight_history` and `body_measurements` rows for the authenticated owner.

It uses explicit columns, deterministic ordering, 500-row fail-closed bounds per table, and one read-only repeatable-read transaction. Internal IDs, revisions, ownership/device metadata, tombstones, and other users are excluded.

Evidence: `docs/privacy/data-access-export-progress-projection.md`.

### Implemented health and recovery projection

`limitations_recovery_and_safety_context` covers active `user_limitations` and `recovery_check_ins` rows for the authenticated owner.

It uses explicit columns, deterministic ordering, fail-closed bounds of 250 limitations and 500 recovery check-ins, and one read-only repeatable-read transaction. It preserves user-facing classifications, dates, movement patterns, recovery scores, and notes without inferring diagnoses or recommendations.

Evidence: `docs/privacy/data-access-export-health-projection.md`.

### Implemented nutrition projection

`nutrition_and_meal_data` covers active `food_entries`, `meal_templates`, `nutrition_targets`, and `nutrition_library_items` rows for the authenticated owner.

JSON-backed records are rebuilt through strict versioned parsers. Raw `entryData`, `templateData`, and `snapshot` containers, provider identifiers, attribution internals, IDs, revisions, ownership/device metadata, and tombstones are excluded. Malformed or inconsistent JSON fails closed.

Evidence: `docs/privacy/data-access-export-nutrition-projection.md`.

### Implemented workouts projection

`workouts_programs_and_exercises` covers active `workout_templates`, `workout_sessions`, normalized `workout_session_exercises`, `workout_sets`, `training_programs`, and `custom_exercises` rows for the authenticated owner.

Templates, programs, and custom exercises are rebuilt through strict versioned parsers. Sessions are rebuilt from normalized exercises and sets with validated relationships and ordering. Raw JSON containers, internal row and relationship IDs, source-set IDs, Coach run/session IDs, rationale codes, revisions, ownership/device metadata, tombstones, and arbitrary metadata are excluded.

The source fails closed above 250 templates, 1,000 sessions, 5,000 normalized exercises, 20,000 sets, 250 programs, or 500 custom exercises. All six tables share one read-only repeatable-read snapshot.

Evidence: `docs/privacy/data-access-export-workouts-projection.md`.

### Implemented Coach projection

`coach_reviews_proposals_and_run_history` covers the authenticated owner's `coach_runs` and `coach_agent_runs` history.

All nine current request types use explicit result parsers. The projection exposes only bounded user-facing metrics, proposals, readiness, confirmation/application state, failure codes, and stage chronology. It excludes run/stage/child/source/target/exercise/limitation IDs, idempotency keys, revisions, raw request/context/result/input/output/error payloads, policy/provider/model/usage metadata, prompts, hidden reasoning, validation paths, and internal diagnostics.

The source validates domain/request/result/terminal consistency, run and stage timestamps, stage ownership, and stage sequence. It fails closed above 500 runs or 5,000 stages. Both tables share one read-only repeatable-read snapshot.

Evidence: `docs/privacy/data-access-export-coach-projection.md`.

None of the implemented projections is invoked by export preparation or the optional route. They are not assembled together and do not remove the global assembly blocker.

### Notice only

Notice-only tables include synchronization operations and conflicts, export attempt-control state, Social anti-abuse state, moderation/restriction records, and managed-media governance records.

These tables contain mixed-policy, security, third-party, or internal lifecycle fields. A future response may require a bounded human-readable explanation or reviewed subset, not raw records.

### Excluded secrets

Sessions, password-reset tokens, and account-deletion receipts are not selectable export sources.

Forbidden classes include refresh-token hashes, password-reset token hashes, deletion status-secret hashes, session/device security identities, security-control material, and internal blocker state. The `users` candidate policy also excludes password hashes and internal primary-key state.

### Not account scoped

Shared exercise catalogs, food catalogs, and provider cache records are `not_account_scoped`. They are not user export records merely because an account used search or lookup functionality.

## Field minimization

Every projection must apply explicit allowlists before serialization. Removing values after raw serialization is not an accepted design.

High-risk exclusions include:

- password and token hashes;
- full idempotency keys;
- raw sync payloads and internal revisions;
- ownership and device identifiers;
- anti-abuse state;
- private object-storage keys;
- moderation/provider payloads;
- hidden model reasoning;
- internal snapshot hashes;
- reviewer and legal-hold authorization material;
- other users' private fields.

The six implemented projections follow this pattern. Remaining candidate surfaces must do the same.

## Failure semantics

Malformed requests return `request_invalid` without invoking the password verifier. Incorrect passwords return `identity_reverification_failed`. Verifier or database unavailability returns `identity_reverification_unavailable` without infrastructure details.

A successfully re-verified request still returns `blocked` with bounded unresolved issues, including:

- complete multi-surface assembly not implemented;
- audit record not implemented;
- durable limiter not injected into an approved route composition;
- secure delivery not implemented;
- mobile companion export not implemented;
- mixed-policy projection review when required;
- provider disposition evidence when required.

The durable limiter and six allowlisted projections reduce source-design blockers but do not activate the route or authorize assembly or delivery.

## Required future backend work

Before an export route can be considered complete:

1. Approve authenticated route composition, stable error codes, and regional behavior.
2. Bind session authentication and current-password verification to one request lifecycle.
3. Inject the durable limiter in a separately reviewed deployed composition and validate cleanup and monitoring.
4. Implement ownership-safe allowlisted projections for the remaining selected surfaces.
5. Define deterministic multi-surface assembly, ordering, pagination/snapshot semantics, and maximum export size.
6. Define idempotency, duplicate-request, and committed-response-loss behavior.
7. Persist privacy-safe audit state without export contents or credentials.
8. Decide synchronous response versus secure expiring/revocable delivery.
9. Add provider/environment lifecycle evidence where external delivery is selected.
10. Define cleanup of generated artifacts and failed jobs.
11. Add PostgreSQL isolation and malformed-data evidence for every selected surface.

## Required mobile and review work

Backend source alone cannot complete the user-facing control. Remaining work includes mobile-local data transformation, explicit confirmation and status presentation, EN/RU localization, accessibility review, retry/unavailable copy, reviewed privacy disclosures, policy/legal review, and real-device/deployed-backend validation after authorization.

## Authorization boundaries

This source work does not authorize route activation, deployment, migration outside CI, production or staging data access, provider selection or credentials, storage/email delivery, worker scheduling, production export generation, legal-hold or moderation-record mutation, native build, OTA/EAS publication, or public policy publication.
