# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `6b6fa2eaf07e2ce4a123901b41171aba7e1247ed` (PR #199 — authenticated export status/grant/download runtime).
- Current package: PR #200, `roadmap/p9d-export-committed-artifact-builder`.
- Repository history is authoritative over stale cross-repository prose.

No source completion here authorizes backend deployment, production migration execution, provider credentials, production object writes/deletion, worker scheduling, mobile OTA/EAS/native release actions or production activation.

## P9-D source chain

The authenticated data-access export source boundaries now cover:

1. strict preparation and same-invocation current-password re-verification;
2. durable account-scoped preparation-attempt limiting;
3. seven ownership-safe candidate projections;
4. deterministic all-or-nothing multi-surface assembly;
5. canonical audit/idempotency identity;
6. durable owner-bound export-request persistence;
7. preparation → durable audit create/replay/conflict while export generation remains blocked;
8. audited assembly execution with an **8 MiB** hard serialized JSON ceiling;
9. deterministic JSON artifact bytes with exact byte length and SHA-256;
10. private object-storage namespace and integrity-checked storage/read contracts;
11. owner-session-bound short-lived download authorization;
12. durable artifact/grant/cleanup metadata plus concurrency-safe cleanup claiming;
13. source-only authenticated status, grant issuance and POST download runtime from PR #199;
14. current PR #200: committed-request-only artifact construction before any projection loader executes.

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

PR #199 is merged on `main`.

It adds source-only authenticated routes for already-existing durable artifacts:

- owner-scoped artifact status;
- short-lived grant issuance;
- authenticated POST download using the raw grant token only in a strict JSON request body;
- exact private-object integrity verification before bytes are returned.

The runtime does not expose object keys, grant hashes, request fingerprints, owner IDs or provider internals in public DTOs.

`DATA_ACCESS_EXPORT_DELIVERY_ENABLED` defaults to `false`. Production configuration with this flag enabled is rejected, including direct `createApp` configuration overrides. Non-production composition also fails startup when the required runtime dependency is missing.

PR #199 does **not** make `/prepare` generate an export artifact and does not activate production delivery.

## PR #200 — committed request → deterministic artifact boundary

The current package makes the durable request row the sole source of truth for execution after audit persistence.

The new boundary accepts only:

- authenticated owner ID;
- opaque request reference;
- an owner-scoped committed-request reader;
- projection loaders.

It does not accept a second public `surfaceIds` list.

Before the first projection loader executes, committed state must pass all of these checks:

- owner and request-reference match;
- audit schema version 1;
- preparation schema version 1;
- `json_v1` format;
- candidate-only, unique surface IDs in canonical order;
- lowercase SHA-256 request fingerprint;
- optional idempotency-key hash is lowercase SHA-256 rather than a raw key;
- recomputed request fingerprint matches the committed request;
- valid creation/re-verification timestamps with re-verification no later than request creation.

Only then does the builder call the existing audited execution layer and deterministic JSON artifact generator. The existing 8 MiB ceiling remains authoritative. Any committed-state, loader, contract, serialization or size failure returns no artifact.

This package performs no storage write and no durable artifact lifecycle mutation.

## Durable delivery metadata and cleanup

Migration `0039_data_access_export_delivery_persistence.sql` remains the source schema for:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

Key invariants remain:

- one artifact per durable export request;
- private object key `private/data-access-export/v1/<opaque-artifact-reference>.json`;
- application artifact retention no later than 24 hours;
- grant lifetime hard-capped at 15 minutes, default 5 minutes;
- no raw download-token column;
- composite PostgreSQL owner foreign keys prevent cross-owner request/artifact/grant linkage;
- cleanup uses `FOR UPDATE SKIP LOCKED`, lease expiry, claim token and bounded attempts;
- an artifact is durably marked `deleted` only after external storage deletion succeeds;
- account deletion is blocked until required export-object cleanup evidence is complete.

Passing CI applies migration `0039` only to disposable CI PostgreSQL. This work does not execute it against production.

## Current fail-closed product state

Still true after PR #199 and throughout PR #200:

- `/prepare` authenticates, rate-limits, re-verifies current password and persists/replays audit state, but still returns `DATA_EXPORT_NOT_AVAILABLE`;
- `/prepare` does not invoke the new committed artifact builder;
- no generation → storage → durable lifecycle convergence service is composed;
- no selected production private-object-storage environment or credentials exist in this work;
- production delivery-route activation is rejected by configuration;
- no cleanup scheduler/worker is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level status/grant/download routes from #199 are therefore not evidence of product or production availability.

## Validation boundary for PR #200

Require exact-head Backend CI success for:

- lint;
- Prettier formatting;
- TypeScript build;
- production configuration validation;
- full non-DB Vitest suite, including committed-request artifact tests.

No schema/migration change is made by PR #200, so production migration execution is neither required nor authorized.

Review PR threads/comments before exact-head merge.

## Next safe P9-D boundary

After PR #200 is green and merged, implement a bounded **generation → private storage → durable lifecycle convergence service** using the already committed request and deterministic artifact.

That package should prove at minimum:

1. one durable artifact identity per committed request under replay/concurrency;
2. existing matching private bytes can be recognized after response loss without blindly replacing them;
3. ambiguous storage reads fail closed rather than overwriting unknown bytes;
4. metadata/body SHA-256 and byte length are checked before `available` is committed;
5. durable state transition is CAS/owner scoped;
6. retry after storage success + database response loss converges to the same artifact;
7. corrupt/mismatched private bytes cannot become downloadable;
8. storage failure does not produce a false `available` state;
9. terminal/revoked/deleted artifacts are not regenerated implicitly.

Only after that convergence boundary is reviewed should `/prepare` be considered for optional source composition with the execution/storage service. Production provider selection, route activation, cleanup scheduling and deployment remain separate direct-authorization gates.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
