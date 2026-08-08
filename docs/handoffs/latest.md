# Latest Handoff

Updated: 2026-08-08

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `4eb9e8c7d003d2ebc3ec9a2c0f0716d669a8c0a9` (PR #208).
- Current package: PR #209 — source-only data-access export cleanup runtime composition.
- Mobile has independent active work; do not use mobile branch state as backend truth.
- Git history, code, migrations and tests override stale handoff prose.

No deployment, production migration execution, provider selection/credentials, real production object operations, cleanup scheduling, OTA/EAS/native release work or production activation is authorized by this package.

## Merged P9-D chain

1. password re-verification + durable attempt throttling;
2. seven bounded ownership-safe candidate projection sources;
3. deterministic canonical multi-surface assembly;
4. durable audit/idempotency request identity;
5. 8 MiB bounded audited execution + deterministic JSON bytes/hash;
6. durable artifact/grant/cleanup lifecycle and owner-integrity constraints;
7. authenticated source-only status/grant/download runtime;
8. committed request as sole generation authority;
9. response-loss-safe private-storage convergence;
10. optional post-audit `/prepare` → convergence composition;
11. real generation runtime dependency factory;
12. committed-artifact builder seam;
13. transaction-aware export sources;
14. one cross-surface repeatable-read/read-only snapshot;
15. frozen byte identity for durable pending retries;
16. PR #208 durable terminal failure persistence, merged as `4eb9e8c7d003d2ebc3ec9a2c0f0716d669a8c0a9`.

## PR #208 baseline

`generation_drift` and pending `storage_integrity_mismatch` are now durable terminal artifact failures. The owner-scoped state-version CAS records `failed_at`/bounded `failure_code` and advances cleanup due time immediately. Response-loss around that transition is recovered by reread. Transient build/provider/storage-unavailable conditions remain retryable.

Migration `0040_data_access_export_terminal_failure_codes.sql` is merged in source and fully passed PostgreSQL migration/idempotency, export, Social, Sync and account-deletion CI. It has not been executed in production.

## Current PR #209

PR #209 closes the remaining cleanup dependency-graph gap without scheduling cleanup.

It composes:

```text
Database
→ DataAccessExportCleanupOperationRepository
+ explicitly supplied PrivateObjectStorageProvider
→ DataAccessExportCleanupService
→ cleanupDueBatch(limit?)
```

The existing cleanup engine remains authoritative for behavior:

- bounded batch limit;
- bounded claim lease;
- `FOR UPDATE SKIP LOCKED` claim serialization and expired-lease recovery;
- deterministic private export object-key validation;
- storage delete before durable `deleted`/cleanup-complete transition;
- claim release with sanitized error code when storage deletion fails;
- completion only with the active claim token.

Composition invariants added by #209:

- factory construction is lazy and performs no cleanup claim, DB query or storage operation;
- no timer, interval, cron or scheduler is created;
- no provider is selected or configured by the factory;
- dependency-injected construction preserves testability;
- invalid batch/lease values remain rejected by the existing service contract;
- default `src/app/server.ts` does not instantiate the cleanup runtime.

## Current fail-closed product state

- default server still does not register export preparation/generation;
- generation/delivery/cleanup runtimes are absent from the default server path;
- production delivery enablement remains blocked;
- no production storage provider/environment/credentials are activated;
- no cleanup worker is scheduled or deployed;
- no mobile export UI is enabled;
- migration `0040` has not been executed in production;
- no backend deployment has occurred.

Source completeness must not be described as product/production availability.

## Validation required for #209

Require exact-head Backend CI success for:

- lint;
- Prettier;
- TypeScript build;
- production configuration validation;
- full non-DB Vitest suite, including cleanup-runtime composition tests;
- no unresolved review threads.

PR #209 changes no schema or migration.

## Next gate after #209

Once #209 is merged, perform a source-only **activation-readiness audit** before any real environment is selected.

The audit should enumerate the exact remaining authorized decisions and wiring for a controlled non-production exercise: route/runtime composition, cleanup scheduler ownership/cadence, concrete private-storage provider and environment evidence, credentials boundary, observability without export payload leakage, configuration defaults, disable/rollback path, and migration/deployment order.

Do not actually select credentials/provider environment, schedule workers, register production behavior, execute migrations, deploy backend code or enable mobile/product behavior without direct authorization.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, select/activate storage credentials or environment, schedule workers, access production data, perform real production export writes/deletes, publish OTA/EAS, run native release actions or activate production without a direct request.
