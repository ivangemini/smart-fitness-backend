# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `e207a5fd0219a0fbb49161df6661a2cc75c3c3e7` (PR #210 — DB-backed delivery runtime composition).
- Current package: PR #211, `roadmap/p9d-export-prepare-route-options-composition`.
- Repository history, code, migrations and tests override stale prose.

No source completion here authorizes backend deployment, production migration execution, provider selection/credentials, production object operations, cleanup scheduling, route activation, mobile OTA/EAS/native release actions or production activation.

## P9-D source chain

The export source boundary now includes password re-verification, durable attempt throttling, seven ownership-safe projections, deterministic assembly/artifacts, audit/idempotency, durable artifact/grant/cleanup state, private-storage contracts, authenticated delivery behavior, committed-request authority, response-loss-safe storage convergence, shared PostgreSQL snapshot semantics, frozen retry byte identity, durable terminal failures, cleanup runtime composition and DB-backed delivery runtime composition.

No end-to-end export is product-available by default.

## PR #209 — cleanup runtime composition

PR #209 is merged as `f9a8b40594fc2b4520f22ea95fef76b97b5b458a`.

It composes `DataAccessExportCleanupOperationRepository + DataAccessExportCleanupService + explicitly supplied PrivateObjectStorageProvider` behind a lazy bounded cleanup runtime. It starts no scheduler or loop.

## PR #210 — delivery runtime composition

PR #210 is merged as `e207a5fd0219a0fbb49161df6661a2cc75c3c3e7`.

It composes:

```text
DataAccessExportRuntimeRepository
+ DataAccessExportDeliveryRepository
+ explicitly supplied PrivateObjectStorageProvider
→ DataAccessExportDeliveryRuntimeService
→ getStatus / issueGrant / download
```

Construction is lazy. The existing service remains authoritative for owner-scoped status, grant hashing/lifetime, expiry/state checks, private-byte integrity verification and sanitized output. PR #210 registers no route and changes no delivery enablement flag.

## Current PR #211 — preparation route-options composition

`registerDataAccessExportRoutes()` already performs current-password verification and uses `DataAccessExportRequestRepository` as its default durable audit persister. The remaining preparation dependency gap was the absence of one DB/storage-backed `DataAccessExportRouteOptions` factory.

PR #211 composes:

```text
Database
→ createPostgresDataAccessExportAttemptGuard()
→ consumeAttempt

Database + explicitly supplied PrivateObjectStorageProvider
→ createPreparedDataAccessExportConvergenceRuntime()
→ convergePreparedExport

{ consumeAttempt, convergePreparedExport }
→ DataAccessExportRouteOptions
```

Important invariants:

- factory construction performs no attempt consumption, DB query, generation or storage operation;
- `persistAudit` remains undefined so the existing route keeps its established owner-scoped repository default;
- the same optional deterministic clock can be passed to attempt limiting and generation lifecycle construction;
- generation retention remains bounded by the existing convergence/runtime contract;
- no route is registered by the factory;
- `createApp` and `server.ts` remain unchanged;
- no provider is selected/configured by this package.

## Activation-readiness audit finding

After #211, the remaining source-composition question is whether preparation/generation, authenticated delivery and cleanup should be exposed as one **unregistered export runtime bundle** constructed from one `Database + PrivateObjectStorageProvider` pair.

Such a bundle would make same-provider composition explicit while still performing no route registration, no delivery enablement and no cleanup scheduling. This is the next safe source-only package to evaluate/implement before declaring the code path activation-ready.

## Current fail-closed product state

Still true through PR #211:

- default `src/app/server.ts` does not register export preparation/generation;
- generation, delivery and cleanup runtimes are not instantiated by the default server;
- no production private-storage provider/environment/credentials are selected or activated for export;
- `DATA_ACCESS_EXPORT_DELIVERY_ENABLED` remains disabled by default and rejected in production;
- no cleanup worker/scheduler is deployed or scheduled;
- migration `0040` has not been executed in production;
- no mobile export UI is enabled;
- no backend deployment has occurred.

Source-level composition is not evidence that user export is live in production.

## Validation boundary for PR #211

Require exact-head Backend CI success for lint, Prettier, TypeScript build, production configuration validation and the full non-DB Vitest suite, plus focused route-options composition coverage and no unresolved review threads.

PR #211 changes no schema or migration.

## Next safe P9-D boundary

After PR #211 is green and merged, add or conclusively reject the source-only unified export runtime bundle. If implemented, it must reuse one explicitly supplied storage provider for preparation/generation, delivery and cleanup and remain completely unregistered/unscheduled.

After that, rerun activation-readiness. Provider/environment selection, credentials, route registration, cleanup scheduling, staging exercise, production migration/deployment, mobile UI and product activation remain direct-authorization gates.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
