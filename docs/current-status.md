# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `47fe21a84cfea788bb5f3d77a670fcf306b287c9` (PR #203 — source-only generation runtime composition).
- Current package: PR #204, `roadmap/p9d-export-artifact-builder-seam`.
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
14. PR #203 real source-only generation runtime factory wiring the committed-request reader, seven projections, durable artifact store and an explicitly supplied private-storage provider;
15. current PR #204: an injectable committed-artifact builder seam inside storage convergence so a future shared-snapshot builder can own request + multi-surface consistency without duplicating lifecycle/storage logic.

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

## PRs #199–#202 — established export boundaries

- **#199** provides source-only authenticated status, short-lived grant issuance and POST download for already-durable artifacts. Production delivery enablement remains rejected by configuration.
- **#200**, merged as `becbc037237fb6391decac806384420dc70d2239`, makes the durable request row the sole generation authority after audit persistence.
- **#201**, merged as `6a1dde221891a0aa7acbfd9a3b10420061bdf55f`, adds non-destructive private-storage convergence and DB/storage response-loss recovery. Concurrent retries converge to one durable artifact identity; exactly-once external PUT is not claimed because the provider interface has no conditional-create primitive.
- **#202**, merged as `c7eae5297a08b9524e270d6dea9750a6144fddb2`, composes post-audit `/prepare` into convergence using only `{ userId, requestReference }`, hides internal generation/provider state from public responses and blocks direct production convergence injection.

## PR #203 — real generation runtime composition

PR #203 is merged as `47fe21a84cfea788bb5f3d77a670fcf306b287c9`.

It closes the dependency-graph gap between PR #202 and the existing generation/storage primitives by composing:

- `DataAccessExportRequestRepository` as the owner-scoped committed-request reader;
- all seven existing bounded owner-scoped projection repositories;
- the seven existing pure projection functions;
- `DataAccessExportDeliveryRepository` as the durable convergence store;
- an explicitly supplied `PrivateObjectStorageProvider`;
- `convergeCommittedDataAccessExportStorage()`;
- the sanitized `PreparedDataAccessExportConvergence` contract consumed by PR #202.

The factory performs no DB query or object-storage operation during construction. It does not select/configure a provider and is not registered by the default server.

## Current PR #204 — snapshot-ready artifact-builder seam

PR #204 changes the storage-convergence build boundary without changing the established default behavior.

`convergeCommittedDataAccessExportStorage()` now accepts exactly one of:

- the existing `requests + loaders` dependencies; or
- an injected `artifactBuilder({ authenticatedUserId, requestReference })`.

Important invariants:

- the legacy/default path still delegates to `buildCommittedDataAccessExportArtifact()` with the same request reader and loader map;
- the injected builder receives only trimmed authenticated owner ID + committed request reference;
- request surface selection remains owned by the committed request, not by HTTP input;
- an unexpected builder exception fails closed as retryable `artifact_build_blocked`;
- builder failure occurs before artifact-row creation or private-storage PUT/delete;
- the downstream durable lifecycle, non-destructive storage inspection, integrity verification, response-loss recovery and availability CAS remain unchanged.

This seam exists specifically so a later shared PostgreSQL snapshot implementation can own committed-request + selected projection reads while reusing the proven lifecycle/storage convergence state machine.

## Cross-surface snapshot finding

The seven current projection repositories each establish their own `REPEATABLE READ READ ONLY` transaction. That gives a stable snapshot **within each surface**, but it does not guarantee one database snapshot across all selected surfaces.

A naive outer transaction is not sufficient because the current repository methods unconditionally open their own transaction and issue `SET TRANSACTION`. The next implementation should therefore add an explicit transaction-aware read seam instead of relying on nested transactions/savepoints or query interception.

`BaseRepository` already accepts the repository-level DB abstraction, so transaction-scoped repository instances are structurally possible once export source methods are adjusted to read from a supplied transaction without opening another one.

## Durable delivery metadata and cleanup

Migration `0039_data_access_export_delivery_persistence.sql` remains the source schema for:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

Existing invariants remain:

- one artifact row per durable export request;
- private key `private/data-access-export/v1/<opaque-artifact-reference>.json`;
- application retention no later than 24 hours;
- grant lifetime hard-capped at 15 minutes, default 5 minutes;
- no raw download-token column;
- composite owner foreign keys prevent cross-owner request/artifact/grant linkage;
- cleanup uses bounded lease/claim semantics;
- durable `deleted` is committed only after external storage deletion succeeds;
- account deletion remains blocked until required external export-byte cleanup evidence is complete.

PR #204 changes no schema and authorizes no production migration execution.

## Current fail-closed product state

Still true through PR #204:

- default `src/app/server.ts` calls `createApp({ config })` without `dataAccessExportRoutes`, so export preparation/generation is absent from the default server runtime;
- the PR #203 generation factory and PR #204 injected-builder path are not instantiated by the default server;
- no production private-object-storage provider/environment/credentials are selected or activated;
- production delivery-route enablement remains rejected by configuration;
- no cleanup worker/scheduler is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level composition is not evidence that user export is live in production.

## Validation boundary for PR #204

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB Vitest suite;
- focused injected-builder tests proving fail-closed behavior before persistence/storage writes;
- no unresolved PR review threads.

No schema/migration files change in PR #204, so PostgreSQL migration execution is not required for this seam package.

## Next safe P9-D boundary

After PR #204 is green and merged, implement the **shared-snapshot artifact builder** behind the new seam.

The package should:

1. begin one PostgreSQL `REPEATABLE READ READ ONLY` transaction before reading the committed request and any selected projection source;
2. validate the committed request inside that same snapshot;
3. run only selected surface reads inside that same transaction without nested source transactions;
4. reuse existing per-surface bounds, pure projection functions, audited assembly, global 8 MiB ceiling and deterministic JSON artifact generation;
5. prove with PostgreSQL concurrency evidence that a write committed after snapshot establishment cannot produce a mixed old/new cross-surface artifact;
6. keep retry/terminal/storage/lifecycle semantics in the existing convergence layer;
7. keep default-server/provider/product activation disabled.

After shared-snapshot semantics are proven, review retry determinism before durable artifact creation, durable terminal generation failures and cleanup-worker composition as separate bounded packages.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
