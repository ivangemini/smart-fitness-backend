# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `e5664bf85dab929d6828956e29802d242d00332b` (PR #204 — snapshot-ready committed-artifact builder seam).
- Current package: PR #205, `roadmap/p9d-export-snapshot-aware-sources`.
- Repository history, code, migrations and tests override stale prose.

No source completion here authorizes backend deployment, production migration execution, provider selection/credentials, production object writes/deletion, cleanup scheduling, mobile OTA/EAS/native release actions or production activation.

## P9-D source chain

The data-access export source boundary now covers:

1. same-invocation current-password re-verification;
2. durable account-scoped preparation-attempt limiting;
3. seven bounded ownership-safe candidate projection sources;
4. deterministic canonical multi-surface assembly;
5. audit/idempotency identity and durable owner-bound request persistence;
6. audited execution with an **8 MiB** hard serialized JSON ceiling;
7. deterministic JSON artifact bytes with exact byte length and SHA-256;
8. durable artifact/grant/cleanup metadata and owner-integrity constraints;
9. private object-storage inspection/read/write/delete contracts;
10. PR #199 authenticated source-only artifact status, grant and POST-download runtime;
11. PR #200 committed request as the sole generation authority;
12. PR #201 response-loss-safe generation/storage/lifecycle convergence;
13. PR #202 optional post-audit `/prepare` → convergence composition using authenticated owner + persistence-owned request reference only;
14. PR #203 real source-only generation runtime dependency composition;
15. PR #204 injectable committed-artifact builder seam preserving the existing convergence state machine;
16. current PR #205: transaction-aware source repositories that can either establish their historical per-surface repeatable-read/read-only snapshot or reuse one already-established shared snapshot without a nested transaction.

No end-to-end export is product-available by default.

## Candidate export surfaces

Canonical order remains:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

Received Social notifications remain excluded. Managed media, sync internals, export-control metadata and provider/operational metadata remain notice-only rather than recursively entering the export payload.

## PRs #200–#204 — established execution boundaries

- **#200**, merged as `becbc037237fb6391decac806384420dc70d2239`, makes the durable request row the sole generation authority after audit persistence.
- **#201**, merged as `6a1dde221891a0aa7acbfd9a3b10420061bdf55f`, adds non-destructive private-storage convergence and DB/storage response-loss recovery.
- **#202**, merged as `c7eae5297a08b9524e270d6dea9750a6144fddb2`, composes post-audit `/prepare` into convergence using only `{ userId, requestReference }` and keeps internal generation/provider state out of public responses.
- **#203**, merged as `47fe21a84cfea788bb5f3d77a670fcf306b287c9`, supplies the real source-only generation dependency graph over the committed-request reader, seven projections, durable artifact store and an explicitly supplied private-storage provider.
- **#204**, merged as `e5664bf85dab929d6828956e29802d242d00332b`, adds an injectable committed-artifact builder seam to `convergeCommittedDataAccessExportStorage()` while retaining the historical `requests + loaders` path as the default.

## Current PR #205 — snapshot-aware source repositories

PR #205 introduces `DataAccessExportRepositoryBase` with two explicit modes:

- `managed` — default compatibility mode; opens one repository-local transaction and sets it to `REPEATABLE READ READ ONLY` before any source query;
- `existing_snapshot` — executes the exact same query body on the supplied `RepositoryDb` without opening another transaction or issuing another `SET TRANSACTION`.

All seven candidate source repositories now share this shell:

- profile/account;
- workouts/programs/exercises;
- nutrition/meals;
- progress/measurements/weight;
- limitations/recovery/safety context;
- Coach run history;
- complete Social source.

The mechanical refactor intentionally leaves their SQL query bodies, ownership predicates, ordering, hard row ceilings, normalization checks and returned record contracts unchanged.

### Snapshot evidence

Unit evidence verifies:

- default mode opens/configures a managed snapshot;
- `existing_snapshot` does not call `transaction()` and uses the supplied DB object directly.

A dedicated PostgreSQL test establishes a real outer `REPEATABLE READ READ ONLY` transaction, supplies a transaction-scoped `RepositoryDb` whose nested `transaction()` method is a fail-fast trap, and successfully loads the profile export source. The test is permanently included in `Backend PostgreSQL CI` migrated-schema validation.

This closes the nested-transaction prerequisite for the next shared-snapshot artifact builder. PR #205 itself does **not** yet place committed-request validation and all selected surfaces inside one outer transaction.

## Durable delivery metadata and cleanup

Migration `0039_data_access_export_delivery_persistence.sql` remains the source schema for:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

Existing invariants remain unchanged: one artifact identity per request, private object keys, <=24-hour application retention, <=15-minute grant lifetime, hashed grant tokens only, owner-integrity foreign keys, bounded cleanup claims and deletion completion only after external object deletion succeeds.

PR #205 changes no schema and authorizes no production migration execution.

## Current fail-closed product state

Still true through PR #205:

- default `src/app/server.ts` calls `createApp({ config })` without `dataAccessExportRoutes`;
- PR #203 runtime, PR #204 builder seam and PR #205 snapshot-aware source mode are not instantiated by the default server;
- no production private-object-storage provider/environment/credentials are selected or activated;
- production delivery-route enablement remains rejected by configuration;
- no cleanup worker/scheduler is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level composition is not evidence that user export is live in production.

## Validation boundary for PR #205

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB Vitest suite;
- Backend PostgreSQL CI, including migration apply/idempotency, live existing-snapshot reuse evidence and existing Social/Sync regressions;
- no unresolved PR review threads.

## Next safe P9-D boundary

After PR #205 is green and merged, implement the **shared-snapshot committed-artifact builder** behind the PR #204 seam.

The package should:

1. start one PostgreSQL `REPEATABLE READ READ ONLY` transaction;
2. read/validate the owner-scoped committed export request inside that transaction;
3. construct only the committed-request-selected source repositories in `existing_snapshot` mode over that same transaction;
4. run selected surface reads and pure projections inside that one snapshot;
5. reuse the existing deterministic assembly, audit checks, 8 MiB ceiling and JSON artifact serializer;
6. prove with PostgreSQL concurrency evidence that a write committed after snapshot establishment cannot yield a mixed old/new artifact across surfaces;
7. inject the resulting builder into PR #204 convergence so storage/lifecycle response-loss behavior remains unchanged;
8. keep default-server/provider/product activation disabled.

After that, review retry determinism before durable artifact creation, durable terminal generation-failure semantics and cleanup-worker composition as separate bounded packages.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
