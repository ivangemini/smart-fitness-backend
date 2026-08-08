# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `f9a8b40594fc2b4520f22ea95fef76b97b5b458a` (PR #209 — source-only cleanup runtime composition).
- Current package: PR #210, `roadmap/p9d-export-delivery-runtime-composition`.
- Repository history, code, migrations and tests override stale prose.

No source completion here authorizes backend deployment, production migration execution, provider selection/credentials, production object operations, cleanup scheduling, mobile OTA/EAS/native release actions or production activation.

## P9-D source chain

The data-access export source boundary now covers:

1. same-invocation current-password re-verification;
2. durable account-scoped preparation-attempt limiting;
3. seven bounded ownership-safe candidate projection sources;
4. deterministic canonical multi-surface assembly;
5. durable audit/idempotency request identity;
6. 8 MiB bounded audited execution + deterministic JSON bytes/hash;
7. durable artifact/grant/cleanup lifecycle and owner-integrity constraints;
8. private object-storage contracts;
9. authenticated status/grant/download service behavior;
10. committed request as sole generation authority;
11. response-loss-safe private-storage convergence;
12. post-audit `/prepare` → convergence source composition;
13. generation runtime dependency composition;
14. committed-artifact builder seam;
15. transaction-aware export sources;
16. one cross-surface repeatable-read/read-only PostgreSQL snapshot;
17. frozen byte identity for durable pending retries;
18. durable terminal generation/storage-integrity failures;
19. source-only cleanup runtime composition;
20. current PR #210 DB-backed delivery runtime composition.

No end-to-end export is product-available by default.

## PR #208 — durable terminal failure persistence

PR #208 is merged as `4eb9e8c7d003d2ebc3ec9a2c0f0716d669a8c0a9`.

`generation_drift` and pending `storage_integrity_mismatch` are durable terminal artifact failures. The owner-scoped state-version CAS records failure metadata and advances cleanup due time immediately. Migration `0040_data_access_export_terminal_failure_codes.sql` is merged in source and CI-proven, but has not been executed in production.

## PR #209 — cleanup runtime composition

PR #209 is merged as `f9a8b40594fc2b4520f22ea95fef76b97b5b458a`.

It composes the existing cleanup repository/service with an explicitly supplied `PrivateObjectStorageProvider` behind a lazy `cleanupDueBatch(limit?)` runtime. Factory construction performs no DB or storage operation and starts no timer, cron, scheduler or loop. Existing batch, lease, claim/release and delete-before-durable-completion semantics remain authoritative.

## Current PR #210 — delivery runtime composition

The authenticated delivery service and HTTP routes existed before this package, but there was no DB-backed source factory connecting the service to its existing repositories.

PR #210 adds that missing dependency graph:

```text
Database
→ DataAccessExportRuntimeRepository
→ owner-scoped artifact runtime reads

Database
→ DataAccessExportDeliveryRepository
→ download-grant persistence/read

explicit PrivateObjectStorageProvider
        ↓
DataAccessExportDeliveryRuntimeService
→ getStatus / issueGrant / download
```

Important invariants:

- factory construction is lazy and performs no DB read/write, grant issuance or storage read;
- `DataAccessExportRuntimeRepository` remains the owner-scoped artifact reader;
- `DataAccessExportDeliveryRepository` remains the durable grant store;
- the storage provider must already be supplied explicitly;
- the existing service remains authoritative for token hashing, grant lifetime, artifact expiry/state checks, stored-byte integrity verification and sanitized delivery DTOs;
- the returned service already satisfies the three-method delivery route API;
- PR #210 does not register routes or change `DATA_ACCESS_EXPORT_DELIVERY_ENABLED`.

## Activation-readiness audit finding

The audit after PR #209 found one additional source-only preparation composition gap after delivery composition:

- `registerDataAccessExportRoutes()` already owns current-password verification and default audit persistence;
- `createPostgresDataAccessExportAttemptGuard()` already composes the durable account-scoped attempt limiter;
- `createPreparedDataAccessExportConvergenceRuntime()` already composes generation/storage convergence;
- however, no DB/storage-backed factory currently bundles those pieces into one `DataAccessExportRouteOptions` value.

Therefore the next safe source package after #210 is a **preparation route-options composition boundary**. It must remain unregistered by default and must not select a provider or enable delivery.

## Current fail-closed product state

Still true through PR #210:

- default `src/app/server.ts` does not register export preparation/generation;
- generation, delivery and cleanup runtimes are not instantiated by the default server;
- no production private-object-storage provider/environment/credentials are selected or activated;
- production delivery-route enablement remains rejected by configuration;
- no cleanup worker/scheduler is deployed or scheduled;
- no mobile export UI is enabled;
- migration `0040` has not been executed in production;
- no backend deployment has occurred.

Source-level completion is not evidence that user export is live in production.

## Validation boundary for PR #210

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB Vitest suite;
- focused delivery-runtime composition tests;
- no unresolved PR review threads.

PR #210 changes no schema or migration, so PostgreSQL migration execution is not required for this package.

## Next safe P9-D boundary

After PR #210 is green and merged, add the source-only preparation `DataAccessExportRouteOptions` composition factory using the existing PostgreSQL attempt guard and generation convergence runtime. Do not register that bundle in `createApp` or `server.ts`.

After that package, rerun the activation-readiness audit for any remaining source composition gaps. Provider/environment selection, credentials, route/runtime activation, cleanup scheduling, staging exercise, production migration/deployment, mobile UI and product activation remain direct-authorization gates.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
