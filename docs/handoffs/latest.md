# Latest Handoff

Updated: 2026-08-08

## Checkpoint

P9-D data-access export continuation baseline:

- backend main before the durable-delivery package: `d772ff7be1e7a796dc56268f5c48e40d894e148d` (PR #197, secure private storage/delivery contract);
- the current durable package is PR #198 / its eventual merged history;
- repository history is authoritative over stale handoff wording;
- no deployment, production migration, provider activation or export-route activation is authorized by source completion.

## Implemented source chain

The backend source boundaries now cover:

1. strict preparation and fresh current-password re-verification;
2. durable attempt throttling;
3. seven ownership-safe candidate projections;
4. deterministic all-or-nothing assembly;
5. audit/idempotency identity;
6. durable owner-bound export request persistence;
7. optional-route audit create/replay/conflict while unavailable;
8. audited execution with an 8 MiB hard JSON ceiling;
9. deterministic JSON artifact generation;
10. private object storage and read-time integrity verification;
11. owner-session-bound short-lived grant authorization;
12. durable artifact/grant/cleanup metadata and concurrency-safe cleanup claims.

The seven candidate projections remain profile/account, workouts/programs/exercises, nutrition/meals, progress/measurements/weight, limitations/recovery/safety, Coach review/proposal/history and Social relationships/account activity.

Received Social notifications remain excluded. Managed media, sync internals, provider/operational copies and the export-control tables themselves remain notice-only.

## Durable delivery schema

Migration `0039_data_access_export_delivery_persistence.sql` adds:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

Artifact rows are owner/request scoped, carry an opaque UUID artifact reference, enforce the private export key, SHA-256/length metadata, lifecycle state/version and expiry no later than 24 hours after creation.

There is one artifact per durable export request and one cleanup operation per artifact.

Download-grant rows contain only the token hash plus owner/artifact and bounded timestamps. No raw token column exists. Database grant lifetime is hard-capped at 15 minutes.

## Cleanup concurrency and failure semantics

Cleanup claiming uses deterministic due ordering with `FOR UPDATE SKIP LOCKED`, a UUID claim token, lease expiry and a maximum of 100 attempts.

The PostgreSQL evidence proves:

- concurrent workers claim different due operations;
- an unexpired single-operation lease cannot be reclaimed;
- after lease expiry the same operation can be reclaimed and its attempt count increments;
- the old claim token no longer authorizes a durable transition;
- wrong-token completion cannot mark an artifact deleted;
- storage deletion failure leaves the artifact non-deleted and the operation retryable;
- successful storage deletion precedes durable artifact deletion/cleanup completion;
- account deletion cascades request/artifact/grant/cleanup metadata after external-byte cleanup prerequisites are satisfied.

If storage deletion succeeds but database completion fails, the claim stays leased rather than being falsely reported complete. Lease recovery allows an idempotent delete retry and later durable convergence.

## Account-deletion interlock

The cross-surface deletion plan has an explicit `dataAccessExportArtifacts` evidence state and export-object cleanup step.

Database user deletion is not allowed while export-object cleanup is pending/unknown/blocked. This prevents PostgreSQL cascade from deleting the metadata needed to clean up external private export bytes.

## Privacy/governance alignment

The backend inventory includes all data-access export control tables. The export table-policy registry maps them exactly once as operational/notice-only metadata.

Private object keys, integrity hashes, download-grant hashes, cleanup claim tokens, lifecycle internals and ownership IDs are excluded from user export payloads.

Operational retention still marks the export surface activation-blocked. The blockers are now:

- no selected production private object-storage environment;
- no deployed/scheduled cleanup execution;
- no provider-specific lifecycle/deletion evidence;
- runtime status/grant/download composition remains disabled.

Durable application state is not provider deletion proof.

## Still fail closed

Do not infer product availability from this package:

- default `createApp()` does not compose an active export flow;
- `/prepare` still does not execute assembly/artifact/storage delivery end-to-end;
- no status/download HTTP route is exposed;
- no storage provider credentials/environment are selected;
- no production object write/delete is executed;
- no cleanup scheduler/worker is deployed;
- no mobile export UI is enabled;
- migration `0039` is source/CI only and has not been run in production;
- no backend deployment or production activation has occurred.

## Validation required before merge

Require exact-head success for:

- Backend CI: lint, format check, TypeScript build, production-config validation and full non-DB suite;
- Backend PostgreSQL CI: migration apply + idempotency, migrated-schema tests, export persistence/concurrency/lease/cascade evidence, existing Social API tests and existing Sync PostgreSQL tests;
- Account Deletion Receipt CI.

Review PR threads/comments before exact-head merge.

## Next source boundary

After durable state is merged, the next safe P9-D package can compose authenticated status/grant/download runtime behavior from the existing layers while keeping production activation explicit and disabled by default.

Required properties include:

1. owner-scoped status without object-key/token-hash leakage;
2. audited/reverified preparation before execution;
3. response-loss-safe generation → storage → durable lifecycle convergence;
4. grant issue only for matching available owner artifact;
5. authorization before storage read;
6. exact integrity verification before response body;
7. expiry/revocation boundary tests;
8. account-deletion cleanup interlock;
9. explicit feature/config gate;
10. no provider/deployment assumptions hidden in source composition.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, activate a storage/provider environment, schedule workers, expose the export route, perform real production object writes/deletion, access production data, publish OTA/EAS, run native release actions or activate production without a direct request.
