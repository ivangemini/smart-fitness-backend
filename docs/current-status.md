# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `4fce4232305b1126c146b6d1cfb990718ba48dab` (PR #206 — one shared PostgreSQL export snapshot).
- Current package: PR #207, `roadmap/p9d-export-pending-retry-determinism`.
- Repository history, code, migrations and tests override stale prose.

No source completion here authorizes backend deployment, production migration execution, provider selection/credentials, production object writes/deletion, cleanup scheduling, mobile OTA/EAS/native release actions or production activation.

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
10. authenticated source-only artifact status/grant/download runtime;
11. committed request as sole generation authority;
12. response-loss-safe generation/storage/lifecycle convergence;
13. post-audit `/prepare` → convergence source composition;
14. real source-only generation runtime composition;
15. injectable committed-artifact builder seam;
16. transaction-aware export source repositories;
17. PR #206 one `REPEATABLE READ READ ONLY` snapshot for committed-request validation and every selected projection read;
18. current PR #207: frozen byte identity for a durable `pending_storage` artifact across retries.

No end-to-end export is product-available by default.

## PR #206 — one cross-surface PostgreSQL snapshot

PR #206 is merged as `4fce4232305b1126c146b6d1cfb990718ba48dab`.

The real source-only runtime now generates each attempt inside one PostgreSQL repeatable-read/read-only transaction. The transaction owns the committed-request read and every selected projection source. The existing pure projections, deterministic assembly, per-surface bounds, global 8 MiB ceiling and deterministic JSON serializer remain unchanged.

Permanent PostgreSQL race evidence proves the artifact cannot mix old and new cross-surface states: after a concurrent commit the live DB contained `Snapshot New` plus one new weight, while the already-established export snapshot produced `Snapshot Old` plus an empty weight history.

## Current PR #207 — pending retry determinism

PR #207 makes retry semantics explicit without persisting raw export payloads.

### Byte-identity contract

- **Before a durable artifact row exists:** each retry may open a newer internally-consistent shared snapshot. The first artifact row that is successfully persisted wins.
- **After a durable artifact row exists:** its `byte_length` + SHA-256 freeze the expected byte identity for that export request.
- A later retry must not silently replace that identity with bytes generated from newer user data.

### Pending-storage retry order

For an existing `pending_storage` artifact, convergence now performs:

```text
read durable pending artifact contract
→ inspect its deterministic private object key

matching object
→ no source rebuild
→ owner/state-version CAS to available
→ response-loss reread recovery if needed

missing object
→ rebuild from a fresh shared snapshot
→ accept only exact same byte length + SHA-256
→ otherwise block as artifact_generation_drift

mismatched object
→ block non-retryably
→ no overwrite
→ no delete

storage unavailable
→ retryable block
→ no rebuild/write/delete
```

This closes the important response-loss case where the private PUT committed but its response or subsequent availability CAS was lost: changed user data no longer causes a needless rebuild/hash mismatch when the correct frozen object already exists.

`artifact_generation_drift` is internal and non-retryable for that export request. Public prepare composition continues to expose only the existing generic blocked contract, so provider/storage/hash internals are not leaked.

### Safety invariants

- no raw export JSON is persisted in PostgreSQL;
- no reusable authorization material is persisted;
- no mismatched/unknown private object is overwritten or deleted;
- exact matching private bytes can complete availability without invoking the committed-request reader or any projection loader;
- storage/lifecycle response-loss recovery remains owner-scoped and CAS-protected;
- terminal/revoked/deleted/expired artifacts are not regenerated.

## Durable delivery metadata and cleanup

Migration `0039_data_access_export_delivery_persistence.sql` remains unchanged. The durable artifact row already contains the byte length and SHA-256 needed to freeze byte identity; PR #207 requires no schema change.

Existing invariants remain: one artifact identity per request, private deterministic object keys, <=24-hour application retention, <=15-minute grants, hashed grant tokens only, owner-integrity foreign keys, bounded cleanup claims and deletion completion only after external object deletion succeeds.

## Current fail-closed product state

Still true through PR #207:

- default `src/app/server.ts` does not register export preparation/generation;
- the generation runtime and delivery runtime are not instantiated by the default server;
- no production private-object-storage provider/environment/credentials are selected or activated;
- production delivery-route enablement remains rejected by configuration;
- no cleanup worker/scheduler is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level completion is not evidence that user export is live in production.

## Validation boundary for PR #207

Require exact-head Backend CI success for lint, Prettier, TypeScript build, production configuration validation and the full non-DB Vitest suite, plus no unresolved review threads.

PR #207 changes no schema/migration and does not require PostgreSQL migration execution.

## Next safe P9-D boundary

After PR #207 merges, implement **durable terminal generation-failure semantics**.

The current convergence result can identify non-retryable states such as frozen-byte generation drift or storage-integrity mismatch, but a `pending_storage` row can remain pending until expiry/cleanup even after a terminal generation decision. The next bounded package should define which non-retryable failures transition the durable artifact to `failed`, how failure codes are bounded/sanitized, how response-loss around that CAS is recovered, and how cleanup/account-deletion logic treats failed artifacts.

Do not broaden that package into provider activation or worker scheduling. Cleanup-worker composition remains a separate source package after durable failure semantics.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
