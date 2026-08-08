# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `87a2d06f343b9b03ccde63a8b8f50e93c556e4ba` (PR #205 — transaction-aware export source repositories).
- Current package: PR #206, `roadmap/p9d-export-shared-snapshot-builder`.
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
16. PR #205 transaction-aware export source repositories capable of reusing one caller-owned database snapshot;
17. current PR #206: one PostgreSQL `REPEATABLE READ READ ONLY` snapshot now owns committed-request validation and all selected projection reads before deterministic assembly/artifact generation.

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

## PRs #200–#205 — established execution boundaries

- **#200**, merge `becbc037237fb6391decac806384420dc70d2239`: durable request row becomes the sole generation authority after audit persistence.
- **#201**, merge `6a1dde221891a0aa7acbfd9a3b10420061bdf55f`: non-destructive private-storage convergence plus DB/storage response-loss recovery.
- **#202**, merge `c7eae5297a08b9524e270d6dea9750a6144fddb2`: post-audit `/prepare` composition uses only `{ userId, requestReference }` and hides internal generation/provider state from public responses.
- **#203**, merge `47fe21a84cfea788bb5f3d77a670fcf306b287c9`: source-only generation dependency graph over committed-request reader, seven projections, durable artifact store and explicitly supplied private-storage provider.
- **#204**, merge `e5664bf85dab929d6828956e29802d242d00332b`: injectable committed-artifact builder seam while retaining the historical `requests + loaders` convergence path.
- **#205**, merge `87a2d06f343b9b03ccde63a8b8f50e93c556e4ba`: all seven export source repositories support managed snapshots or reuse of an existing caller-owned snapshot without nested transactions.

## Current PR #206 — one shared committed-export snapshot

PR #206 adds `createSharedSnapshotDataAccessExportArtifactBuilder()` and switches the real source-only generation runtime to use it through the PR #204 builder seam.

The builder performs:

```text
begin transaction
→ SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
→ owner-scoped committed request read/validation
→ create selected projection loaders on the same transaction-scoped RepositoryDb
→ selected owner-scoped source reads
→ existing pure projections
→ existing audited deterministic assembly
→ existing 8 MiB serialized ceiling
→ existing deterministic JSON bytes + SHA-256
→ transaction completes
→ existing durable artifact/storage convergence continues outside the read snapshot
```

Important invariants:

- the snapshot is established before the first committed-request/source read;
- request surface selection still comes only from the committed durable request;
- all seven candidate repository implementations are available over the same transaction through PR #205 `existing_snapshot` mode;
- only committed-request-selected loaders execute because the existing assembly remains selective;
- source query bodies, row ceilings, ownership filters, projection schemas and artifact serializer are reused rather than forked;
- storage/lifecycle response-loss logic remains outside the database read snapshot and is not duplicated;
- the generic dependency-injection convergence helper still supports the legacy `requests + loaders` form for isolated tests, while the real repository-backed runtime now injects the shared-snapshot builder.

### PostgreSQL cross-surface consistency evidence

A deterministic PostgreSQL race test selects profile + progress surfaces and creates this sequence:

1. persisted committed export request exists;
2. a separate transaction takes `ACCESS EXCLUSIVE` on `weight_history`;
3. that transaction changes the user display name from `Snapshot Old` to `Snapshot New` and inserts a new weight, but does not commit;
4. the shared-snapshot artifact builder starts, reads profile inside its repeatable-read snapshot, then blocks trying to read `weight_history`;
5. the test observes the waiting table lock through `pg_locks` and only then commits the concurrent profile + weight transaction;
6. the builder resumes and completes.

Evidence after the fixture correction:

- live database state after the concurrent commit is `Snapshot New` with one weight row;
- generated artifact remains `Snapshot Old` with an empty weight history;
- therefore the artifact cannot combine a pre-commit profile with post-commit progress data.

The test is permanently included in `Backend PostgreSQL CI` migrated-schema validation and has passed there.

## Durable delivery metadata and cleanup

Migration `0039_data_access_export_delivery_persistence.sql` remains the source schema for:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

Existing invariants remain unchanged: one artifact identity per request, private object keys, <=24-hour application retention, <=15-minute grant lifetime, hashed grant tokens only, owner-integrity foreign keys, bounded cleanup claims and deletion completion only after external object deletion succeeds.

PR #206 changes no database schema or migration and authorizes no production migration execution.

## Current fail-closed product state

Still true through PR #206:

- default `src/app/server.ts` calls `createApp({ config })` without `dataAccessExportRoutes`;
- the generation runtime, shared-snapshot builder and delivery runtime are not instantiated by the default server;
- no production private-object-storage provider/environment/credentials are selected or activated;
- production delivery-route enablement remains rejected by configuration;
- no cleanup worker/scheduler is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level completion is not evidence that user export is live in production.

## Validation boundary for PR #206

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB Vitest suite;
- Backend PostgreSQL CI: migration apply/idempotency, existing export persistence/convergence evidence, shared-snapshot race evidence, Social regressions and Sync regressions;
- no unresolved PR review threads.

## Next safe P9-D boundary

After PR #206 is green and merged, inspect **retry determinism before first durable artifact creation**.

Current shared-snapshot generation is internally consistent per attempt, but if no durable artifact row has yet been committed, a later retry can legitimately open a newer database snapshot and produce different bytes after user data changes. The next package should make that semantic explicit and decide whether a committed export request represents:

1. a request identity whose first successful generation snapshot may vary across pre-persistence retries; or
2. a frozen generation attempt whose byte identity must survive retries even before durable artifact persistence.

Do not solve that implicitly by persisting raw export payloads or weakening current fail-closed integrity checks. If stronger retry determinism is required, define bounded durable metadata/attempt-state semantics first, including crash/response-loss behavior and account-deletion cleanup interaction.

After retry determinism, durable terminal generation-failure semantics and cleanup-worker composition remain separate bounded packages before any controlled non-production activation review.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
