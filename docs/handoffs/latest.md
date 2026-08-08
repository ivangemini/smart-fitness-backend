# Latest Handoff

Updated: 2026-08-08

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `87a2d06f343b9b03ccde63a8b8f50e93c556e4ba` (PR #205).
- Current package: PR #206 — shared-snapshot committed-artifact builder.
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
12. PR #204 committed-artifact builder seam, merge `e5664bf85dab929d6828956e29802d242d00332b`;
13. PR #205 transaction-aware export sources, merge `87a2d06f343b9b03ccde63a8b8f50e93c556e4ba`.

## Current PR #206

PR #206 puts committed-request validation and all selected export reads inside one PostgreSQL `REPEATABLE READ READ ONLY` transaction.

The real source-only generation runtime now composes:

```text
shared-snapshot artifact builder
→ begin repeatable-read/read-only transaction
→ committed request reader on transaction DB
→ seven candidate repositories in existing_snapshot mode on the same transaction DB
→ only committed-request-selected loaders execute
→ existing projection + deterministic assembly + 8 MiB bound + JSON artifact
→ return build result
→ existing artifact/storage convergence continues outside the read transaction
```

The PR #204 builder seam keeps database snapshot semantics separate from the already-proven lifecycle/storage response-loss state machine.

### Cross-surface PostgreSQL evidence

The permanent race test creates an old profile/no-weight state, then in a separate blocked transaction stages both a new profile name and a new weight. The builder starts while that transaction is uncommitted, reads profile, and is observed waiting on an `ACCESS EXCLUSIVE` lock at `weight_history`. Only after that wait is proven does the concurrent transaction commit.

The result proves one snapshot:

- live DB after commit: `Snapshot New` + one weight row;
- artifact: `Snapshot Old` + empty weight history.

A per-surface snapshot implementation could have produced old profile + new weight. The #206 test does not.

The evidence runs permanently in Backend PostgreSQL CI.

## Current fail-closed product state

- `src/app/server.ts` still calls `createApp({ config })` without export route composition;
- the source-only generation runtime and shared-snapshot builder are not instantiated by the default server;
- production delivery enablement remains rejected by configuration;
- no production storage environment/credentials are activated;
- no cleanup scheduler/worker is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source completeness must not be described as product/production availability.

## Validation required for #206

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation and full non-DB suite;
- Backend PostgreSQL CI: migration apply/idempotency, shared-snapshot race evidence, existing export persistence/convergence evidence, Social regressions and Sync regressions;
- no unresolved review threads.

PR #206 changes no database schema or migration.

## Next safe source boundary

After #206 merges, inspect retry determinism before the first durable artifact identity is successfully committed.

One shared snapshot now guarantees internally consistent bytes **within one attempt**. It does not by itself guarantee that two pre-persistence retries see the same database snapshot after user data changes.

The next package should explicitly choose and prove the contract rather than relying on accidental timing:

1. either accept “first successful snapshot wins” before durable artifact creation and document/test that semantic;
2. or add bounded durable generation-attempt identity/metadata so retries are tied to one frozen generation decision without persisting raw export payloads or reusable authorization material.

The design must preserve existing response-loss recovery, integrity checks, account-deletion behavior and fail-closed semantics.

After that, durable terminal generation-failure semantics and cleanup-worker composition remain separate packages before any controlled non-production activation review.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, select/activate storage credentials or environment, schedule workers, access production data, perform real production export writes/deletes, publish OTA/EAS, run native release actions or activate production without a direct request.
