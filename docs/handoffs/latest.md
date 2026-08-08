# Latest Handoff

Updated: 2026-08-08

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `e207a5fd0219a0fbb49161df6661a2cc75c3c3e7` (PR #210).
- Current package: PR #211 — source-only export preparation route-options composition.
- Mobile has independent active work; do not use mobile branch state as backend truth.
- Git history, code, migrations and tests override stale handoff prose.

No deployment, production migration execution, provider selection/credentials, real production object operations, cleanup scheduling, route registration, OTA/EAS/native release work or production activation is authorized by this package.

## Merged P9-D chain

The merged chain includes password re-verification, durable attempt throttling, seven export surfaces, deterministic assembly/artifacts, durable audit/idempotency and artifact/grant/cleanup persistence, private-storage contracts, authenticated delivery behavior, committed-request authority, response-loss-safe convergence, one shared PostgreSQL snapshot, frozen pending byte identity, durable terminal failures, cleanup runtime composition and PR #210 DB-backed delivery runtime composition.

PR #210 merge: `e207a5fd0219a0fbb49161df6661a2cc75c3c3e7`.

## Current PR #211

PR #211 supplies the missing preparation options factory:

```text
Database
→ createPostgresDataAccessExportAttemptGuard()
→ consumeAttempt

Database + explicitly supplied PrivateObjectStorageProvider
→ createPreparedDataAccessExportConvergenceRuntime()
→ convergePreparedExport

→ DataAccessExportRouteOptions
```

The route itself remains authoritative for current-password verification and default durable audit persistence. `persistAudit` is intentionally not injected by this factory.

Invariants:

- construction is lazy and performs no attempt consumption, DB read/write, generation or storage operation;
- one optional deterministic clock can be supplied to attempt-window and generation-lifecycle code;
- existing retention bounds remain authoritative;
- no route is registered;
- `createApp` and `server.ts` are unchanged;
- no provider is selected/configured.

## Activation-readiness finding

After #211, the remaining safe source-composition question is a unified, still-unregistered export runtime bundle built from one `Database + PrivateObjectStorageProvider` pair. Such a bundle would explicitly keep preparation/generation, delivery and cleanup on the same provider while performing no activation itself.

This should be evaluated/implemented as the next bounded package before declaring the source dependency graph activation-ready.

## Current fail-closed product state

- default server does not register export preparation/generation;
- generation, delivery and cleanup runtime factories are not instantiated by default;
- production delivery enablement remains blocked;
- no storage provider/environment/credentials are activated for export;
- no cleanup scheduler is running;
- migration `0040` has not been executed in production;
- no mobile export UI is enabled;
- no backend deployment has occurred.

## Validation required for #211

Require exact-head Backend CI success for lint, Prettier, TypeScript build, production configuration validation and the full non-DB Vitest suite, plus focused route-options composition coverage and no unresolved review threads. PR #211 changes no schema or migration.

## Next safe source boundary

After #211 merges, add or conclusively reject the unified unregistered export runtime bundle. Then rerun activation-readiness before crossing any provider/environment/credentials/route-registration/scheduler/staging gate.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, select/activate storage credentials or environment, register export behavior in the default server, schedule workers, access production data, perform real production export writes/deletes, publish OTA/EAS, run native release actions or activate production without a direct request.
