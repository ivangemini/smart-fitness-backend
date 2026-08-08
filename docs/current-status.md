# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `c7eae5297a08b9524e270d6dea9750a6144fddb2` (PR #202 — safe `/prepare` → convergence source composition).
- Current package: PR #203, `roadmap/p9d-export-generation-runtime-composition`.
- Repository history, code, migrations and tests override stale prose.

No source completion here authorizes backend deployment, production migration execution, provider credentials, production object writes/deletion, cleanup scheduling, mobile OTA/EAS/native release actions or production activation.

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
10. authenticated source-only artifact status, grant and POST-download runtime from PR #199;
11. committed-request-only artifact construction from PR #200;
12. response-loss-safe generation/storage/lifecycle convergence from PR #201;
13. PR #202 post-audit `/prepare` composition using only authenticated user ID + persistence-owned committed request reference;
14. current PR #203: a source-only generation runtime factory that supplies PR #202 with the existing real repositories, seven projection loaders, durable artifact store and an already-provided `PrivateObjectStorageProvider`.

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

## PR #199 — authenticated delivery runtime

PR #199 is merged.

It provides source-only authenticated status, short-lived grant issuance and POST download for already-durable artifacts. Raw grant tokens are not persisted. Public delivery DTOs do not expose private object keys, grant hashes, request fingerprints, owner IDs or provider internals.

`DATA_ACCESS_EXPORT_DELIVERY_ENABLED` remains `false` by default and production enablement is rejected by configuration, including direct `createApp` overrides.

## PR #200 — committed request as execution authority

PR #200 is merged as `becbc037237fb6391decac806384420dc70d2239`.

The durable `data_access_export_requests` row is the sole execution authority after audit persistence. The builder accepts authenticated owner ID + opaque request reference, validates committed request identity and only then executes the bounded assembly and deterministic artifact generator. A second HTTP `surfaceIds` list cannot become execution authority.

## PR #201 — private-storage convergence

PR #201 is merged as `6a1dde221891a0aa7acbfd9a3b10420061bdf55f`.

The convergence path is:

```text
committed request
→ deterministic artifact bytes/hash
→ one durable artifact identity per request
→ non-destructive private-storage preflight
→ write only when object is unambiguously missing
→ exact read-back integrity verification
→ owner-scoped state-version CAS to available
```

Response-loss recovery covers committed artifact creation, private PUT and availability CAS. Existing mismatched or ambiguous private bytes are neither overwritten nor deleted. Already-available artifacts are verified rather than rebuilt; terminal or expired artifacts are not implicitly regenerated.

PostgreSQL evidence proves concurrent retries converge to one durable artifact identity and one cleanup row. Exactly-once external PUT is intentionally not claimed because the storage interface has no conditional-create primitive.

## PR #202 — post-audit prepare composition

PR #202 is merged as `c7eae5297a08b9524e270d6dea9750a6144fddb2`.

The optional route composition now:

- receives the persistence-owned committed request reference from audit create/replay;
- invokes convergence only with `{ userId, requestReference }`;
- never forwards the password or reparsed HTTP surface selection after audit commit;
- preserves historical `DATA_EXPORT_NOT_AVAILABLE` when convergence is not composed;
- maps internal generation/storage/persistence failures to generic public 409/503 states;
- exposes only sanitized artifact reference, expiry and replay state on success;
- blocks direct production convergence injection in `createApp`.

This remains dependency-injected source behavior. It does not select a provider or activate the default server.

## Current PR #203 — generation runtime factory

PR #203 closes the remaining source dependency-graph gap between PR #202 and the already-implemented generation/storage primitives.

The factory composes:

- `DataAccessExportRequestRepository` as the owner-scoped committed-request reader;
- all seven existing bounded owner-scoped projection repositories;
- the seven existing pure projection functions;
- `DataAccessExportDeliveryRepository` as the durable convergence store;
- an explicitly supplied `PrivateObjectStorageProvider`;
- `convergeCommittedDataAccessExportStorage()`;
- the sanitized `PreparedDataAccessExportConvergence` contract consumed by PR #202.

The package deliberately does **not**:

- select or configure a storage provider;
- read provider credentials;
- register export routes in `server.ts`;
- add an environment activation flag;
- write/delete a real production object during construction;
- add or run a database migration;
- schedule cleanup work;
- activate mobile UI or production behavior.

Focused tests require all seven candidate loader keys, verify owner-scoped source forwarding/projection, fail when an owner source is absent, and verify internal convergence failure codes remain hidden from the prepare boundary.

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

PR #203 changes no schema and authorizes no production migration execution.

## Current fail-closed product state

Still true through PR #203:

- default `src/app/server.ts` calls `createApp({ config })` without `dataAccessExportRoutes`, so the export preparation/generation route is not registered in the default server runtime;
- the PR #203 factory is not instantiated by the default server;
- no production private-object-storage provider/environment/credentials are selected or activated by this work;
- production delivery-route enablement remains rejected by configuration;
- no cleanup worker/scheduler is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level composition is therefore not evidence that user export is live in production.

## Validation boundary for PR #203

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB Vitest suite;
- no unresolved PR review threads.

No schema/migration file changes in PR #203, so PostgreSQL migration execution is not required for this package.

## Next safe P9-D boundary

After PR #203 is green and merged, review the remaining **cross-surface consistency and activation-readiness boundary** before any staging/provider activation.

The source review should explicitly resolve:

1. whether seven independently repeatable-read projection transactions provide an acceptable export snapshot contract, or whether one shared database snapshot is required;
2. how snapshot semantics interact with existing per-surface row ceilings and the global 8 MiB artifact ceiling;
3. whether retries for a committed request must reproduce identical bytes when underlying user data changes before durable artifact creation;
4. which failure states should remain retryable versus become durable terminal generation failures;
5. what cleanup-worker composition is still required before a non-production end-to-end exercise is safe.

Provider selection, staging evidence, cleanup scheduling, production migration/deployment, mobile UI and product activation remain separate direct-authorization gates.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
