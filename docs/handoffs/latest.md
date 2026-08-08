# Latest Handoff

Updated: 2026-08-08

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `47fe21a84cfea788bb5f3d77a670fcf306b287c9` (PR #203).
- Current package: PR #204 — snapshot-ready committed-artifact builder seam.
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
7. PR #199 authenticated source-only status/grant/download runtime;
8. PR #200 committed request as sole generation authority;
9. PR #201 response-loss-safe private-storage convergence;
10. PR #202 optional post-audit `/prepare` → convergence composition using only authenticated owner + persistence-owned committed request reference;
11. PR #203 real generation runtime dependency factory, merged as `47fe21a84cfea788bb5f3d77a670fcf306b287c9`.

## PR #203 baseline

The source-only factory composes:

```text
Database
→ DataAccessExportRequestRepository
→ seven bounded owner-scoped projection repositories
→ seven pure projection functions
→ DataAccessExportDeliveryRepository
+ explicitly supplied PrivateObjectStorageProvider
→ convergeCommittedDataAccessExportStorage
→ sanitized PreparedDataAccessExportConvergence
```

It selects no provider, performs no constructor-time DB/storage work and remains absent from the default server path.

## Current PR #204

PR #204 adds an injectable committed-artifact builder seam to storage convergence while preserving the existing request-reader + loader path as the default.

The purpose is architectural isolation:

```text
shared-snapshot builder (future)
        ↓
DataAccessExportCommittedArtifactBuildResult
        ↓
existing durable artifact / storage convergence state machine
```

Important invariants:

- exactly one build dependency form is accepted: injected `artifactBuilder` **or** existing `requests + loaders`;
- the builder receives only trimmed authenticated user ID + committed request reference;
- existing default behavior still calls `buildCommittedDataAccessExportArtifact()`;
- a thrown builder error becomes retryable `artifact_build_blocked`;
- builder failure occurs before artifact persistence, PUT or DELETE;
- lifecycle validation, one-artifact identity, storage preflight, hash verification, response-loss recovery and availability CAS are not duplicated or weakened.

## Snapshot finding

Current projection repositories each create their own `REPEATABLE READ READ ONLY` transaction. That is per-surface consistency, not one cross-surface snapshot.

Do **not** solve this by simply wrapping the existing loaders in an outer transaction: the source methods themselves unconditionally call `transaction()` and `SET TRANSACTION`, so nested transaction/savepoint behavior would be the wrong trust boundary.

`BaseRepository` already accepts `RepositoryDb`, which provides a clean direction: add transaction-aware export source reads that can execute directly on a supplied transaction, then instantiate/use all selected sources inside one outer repeatable-read read-only snapshot.

## Current fail-closed product state

- `src/app/server.ts` still calls `createApp({ config })` without export route composition;
- PR #203 runtime and PR #204 builder seam are not instantiated by the default server;
- production delivery enablement is rejected by configuration;
- no production storage environment/credentials are activated;
- no cleanup scheduler/worker is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source completeness must not be described as product/production availability.

## Validation required for #204

Require exact-head Backend CI success for:

- lint;
- Prettier;
- TypeScript build;
- production configuration validation;
- full non-DB Vitest suite;
- focused artifact-builder seam tests;
- no unresolved review threads.

PR #204 changes no schema or migration.

## Next safe source boundary

After #204 merges, implement one shared PostgreSQL snapshot behind the new artifact-builder seam.

Requirements:

1. one outer `REPEATABLE READ READ ONLY` transaction owns committed-request validation and all selected projection reads;
2. selected source readers execute directly on the supplied transaction rather than opening nested transactions;
3. only committed-request-selected surfaces execute;
4. existing row bounds, pure projections, audited assembly, 8 MiB ceiling and deterministic artifact serialization are reused;
5. PostgreSQL concurrency evidence proves a write committed after snapshot establishment cannot create a mixed old/new cross-surface artifact;
6. storage/lifecycle retry and response-loss logic stays outside the snapshot builder and remains unchanged;
7. no default-server/provider/product activation is introduced.

After that, review retry determinism before durable artifact creation, durable terminal generation-failure semantics and cleanup-worker composition as separate packages.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, select/activate storage credentials or environment, schedule workers, access production data, perform real production export writes/deletes, publish OTA/EAS, run native release actions or activate production without a direct request.
