# Smart Fitness Backend Current Status

Updated: 2026-08-09

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `66bf0b5c5f18da8bc31d2410a78a41580cf95bba` (PR #211 — preparation route-options composition).
- Current package: PR #212, `roadmap/p9d-export-runtime-bundle`.
- Repository history, code, migrations and tests override stale prose.

No source completion here authorizes backend deployment, production migration execution, provider/environment selection, credentials, production object operations, cleanup scheduling, route activation, mobile OTA/EAS/native release actions or production activation.

## P9-D source chain

The data-access export source boundary now includes:

1. same-invocation current-password re-verification;
2. durable account-scoped attempt throttling;
3. seven bounded ownership-safe candidate projections;
4. deterministic canonical multi-surface assembly;
5. durable audit/idempotency request identity;
6. audited execution with an 8 MiB hard serialized JSON ceiling;
7. deterministic artifact bytes, byte length and SHA-256;
8. durable artifact/grant/cleanup metadata and owner-integrity constraints;
9. private object-storage contracts;
10. authenticated status/grant/download behavior;
11. committed request as sole generation authority;
12. response-loss-safe storage/lifecycle convergence;
13. one cross-surface PostgreSQL `REPEATABLE READ READ ONLY` snapshot;
14. frozen byte identity after durable pending-artifact persistence;
15. durable terminal generation-drift/storage-integrity failures;
16. DB-backed preparation/generation composition;
17. DB-backed authenticated delivery composition;
18. bounded cleanup runtime composition;
19. current PR #212 unified, unregistered runtime composition using one explicit database/storage pair.

No end-to-end export is product-available by default.

## PR #210 — delivery runtime composition

PR #210 is merged as `e207a5fd0219a0fbb49161df6661a2cc75c3c3e7`.

It composes `DataAccessExportRuntimeRepository + DataAccessExportDeliveryRepository + explicitly supplied PrivateObjectStorageProvider` into the existing authenticated `DataAccessExportDeliveryRuntimeService`. Construction is lazy and registers no route.

## PR #211 — preparation route-options composition

PR #211 is merged as `66bf0b5c5f18da8bc31d2410a78a41580cf95bba`.

It composes the existing PostgreSQL export-attempt guard and generation convergence runtime into `DataAccessExportRouteOptions`. The route remains authoritative for current-password verification and its default durable audit persistence. Construction performs no request, DB or storage work and registers nothing in `createApp` or `server.ts`.

## Current PR #212 — unified unregistered export runtime bundle

PR #212 makes same-provider composition explicit across all export runtime boundaries:

```text
Database + one explicitly supplied PrivateObjectStorageProvider
        ↓
DataAccessExportRouteOptions
  - durable attempt guard
  - preparation/generation convergence

DataAccessExportDeliveryRuntimeService
  - status
  - grant issuance
  - authenticated download

DataAccessExportCleanupRuntime
  - bounded cleanupDueBatch
```

Important invariants:

- the exact same supplied storage-provider instance is passed to preparation/generation, delivery and cleanup;
- the same optional deterministic clock is forwarded to lifecycle-sensitive boundaries;
- generation retention and cleanup lease settings retain their existing bounded validation;
- bundle construction is lazy and performs no DB query, storage read/write/delete, attempt consumption, grant issuance or cleanup claim;
- the bundle registers no HTTP route;
- the bundle starts no timer, interval, cron, scheduler or worker loop;
- `createApp` and `server.ts` remain unchanged;
- no provider or environment is selected/configured by the bundle.

## Activation-readiness audit result

After the PR #212 bundle, the audited export dependency graph has **no remaining hidden source-composition gap** between the implemented domain/repository/service boundaries.

The remaining work crosses explicit environment/activation boundaries rather than requiring another domain implementation package:

1. choose a concrete **non-production** private-object-storage provider/environment;
2. obtain exact provider/environment retention, access, deletion/expiry, failure-monitoring and exceptional-retention evidence required by P9-B3;
3. establish the credentials/secrets boundary for that environment;
4. execute merged database migrations, including `0040`, only in an explicitly authorized non-production environment and in reviewed order;
5. explicitly instantiate the unified bundle with the selected provider;
6. explicitly register preparation routes for the controlled non-production runtime;
7. explicitly enable/register delivery for that non-production runtime;
8. choose cleanup scheduler ownership, cadence and operational restart/lease behavior, then explicitly schedule it;
9. define observability that does not log export payloads, raw grant tokens, reusable authorization, private object keys or sensitive credentials;
10. define disable/rollback behavior before the first controlled end-to-end exercise;
11. run controlled non-production end-to-end evidence before any production or mobile rollout decision.

These are not authorized by this source package.

## Existing activation guards

The source remains deliberately fail closed:

- `PRIVATE_OBJECT_STORAGE_PROVIDER` defaults to unavailable unless explicitly configured;
- the in-memory private-storage provider is available only outside production;
- S3-compatible private storage requires explicit endpoint, region, bucket and credentials;
- `DATA_ACCESS_EXPORT_DELIVERY_ENABLED` defaults to `false`;
- production configuration rejects `DATA_ACCESS_EXPORT_DELIVERY_ENABLED=true`;
- `createApp` rejects production injection of preparation convergence;
- delivery routes require both the delivery flag and an explicitly supplied runtime;
- preparation routes require explicitly supplied route options;
- `src/app/server.ts` does not instantiate or register the unified export bundle;
- no cleanup scheduler exists in the default runtime;
- migration `0040` is merged in source but has not been executed in production;
- no mobile export UI is enabled;
- no backend deployment has occurred from this work.

Source-level activation readiness is therefore not evidence that export is live.

## Validation boundary for PR #212

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB Vitest suite;
- focused unified-bundle lazy-construction coverage;
- no unresolved PR review threads.

PR #212 changes no schema or migration, so no PostgreSQL migration gate is required for this package.

## Next P9-D gate

After PR #212 is green and merged, stop autonomous export activation work at the authorization boundary. The next meaningful step requires explicit user authorization to choose/configure a non-production provider/environment and/or activate route/scheduler wiring for a controlled end-to-end exercise.

Until then, keep export routes, delivery and cleanup scheduling disabled by default and continue unrelated source-only roadmap work if requested.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
