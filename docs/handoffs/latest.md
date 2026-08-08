# Latest Handoff

Updated: 2026-08-08

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `e5664bf85dab929d6828956e29802d242d00332b` (PR #204).
- Current package: PR #205 — transaction-aware export source repositories.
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
11. PR #203 real generation runtime dependency factory, merge `47fe21a84cfea788bb5f3d77a670fcf306b287c9`;
12. PR #204 snapshot-ready committed-artifact builder seam, merge `e5664bf85dab929d6828956e29802d242d00332b`.

## Current PR #205

PR #205 removes the nested-transaction blocker for a real cross-surface snapshot.

`DataAccessExportRepositoryBase` now owns the export read transaction shell:

```text
managed (default)
→ open transaction
→ SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
→ existing source query body

existing_snapshot
→ reuse supplied RepositoryDb directly
→ existing source query body
```

All seven candidate source repositories use this base. Their SQL bodies, owner filters, ordering, bounds, normalization checks and record contracts are intentionally unchanged.

### Evidence

- unit test: managed mode opens/configures the transaction;
- unit test: `existing_snapshot` performs no nested `transaction()` call;
- PostgreSQL test: a real outer repeatable-read/read-only transaction supplies a transaction-scoped DB with nested `transaction()` replaced by a throwing trap; `DataAccessExportProfileRepository` still loads the owner data successfully;
- the PostgreSQL test is wired permanently into `.github/workflows/postgres-ci.yml`.

This proves source repositories can now participate in one caller-owned database snapshot. PR #205 does not itself create the shared multi-surface artifact transaction yet.

## Current fail-closed product state

- `src/app/server.ts` still calls `createApp({ config })` without export route composition;
- the generation runtime, builder seam and snapshot-aware source mode are not instantiated by the default server;
- production delivery enablement remains rejected by configuration;
- no production storage environment/credentials are activated;
- no cleanup scheduler/worker is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source completeness must not be described as product/production availability.

## Validation required for #205

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB suite;
- Backend PostgreSQL CI: migration apply/idempotency, live snapshot-reuse evidence, existing Social regression suite and existing Sync regression suite;
- no unresolved review threads.

PR #205 changes no database schema or migration.

## Next safe source boundary

After #205 merges, implement the shared-snapshot committed-artifact builder behind PR #204.

Requirements:

1. one outer PostgreSQL `REPEATABLE READ READ ONLY` transaction starts before committed-request validation;
2. owner-scoped committed request is read inside that transaction;
3. only committed-request-selected repositories are instantiated in `existing_snapshot` mode over the same transaction;
4. selected reads feed the existing pure projections and deterministic assembly/artifact serializer;
5. existing per-surface row ceilings and global 8 MiB artifact ceiling remain enforced;
6. PostgreSQL concurrency evidence proves a write committed after snapshot establishment cannot create a mixed old/new cross-surface artifact;
7. the builder is injected through PR #204, leaving storage/lifecycle response-loss convergence outside the read snapshot;
8. no default-server/provider/product activation is introduced.

After shared-snapshot semantics are proven, handle retry determinism before first durable artifact creation, durable terminal generation-failure semantics and cleanup-worker composition as separate packages.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, select/activate storage credentials or environment, schedule workers, access production data, perform real production export writes/deletes, publish OTA/EAS, run native release actions or activate production without a direct request.
