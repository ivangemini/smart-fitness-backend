# Latest Handoff

Updated: 2026-08-08

## Checkpoint

P9-D data-access export continuation baseline:

- backend `main` before this slice: `431998bfa85bf169fd68e98a7e46651f70cfa2d9` (PR #196, deterministic bounded JSON artifact generation);
- mobile roadmap sync PR #458 was merged before this slice as `60ed093875633721559ada5d4c1b76dea1549414`;
- backend PRs #192–#196 are merged;
- this slice defines the source-only secure private storage/lifecycle/download authorization boundary.

Use current repository history as authoritative over stale handoffs.

## Export source chain

The implemented source boundaries now cover:

1. strict preparation and fresh current-password re-verification;
2. durable attempt throttling;
3. seven ownership-safe candidate projections;
4. deterministic all-or-nothing multi-surface assembly;
5. audit/idempotency identity;
6. durable owner-bound export request persistence;
7. optional-route audit create/replay/conflict while unavailable;
8. audited execution with an 8 MiB hard JSON ceiling;
9. deterministic in-memory JSON artifact generation;
10. source-only private object lifecycle, integrity and owner-bound download authorization.

The seven candidate projections remain profile/account, workouts/programs/exercises, nutrition/meals, progress/measurements/weight, limitations/recovery/safety, Coach review/proposal/history, and Social relationships/account activity.

Received Social notifications remain excluded. Managed media and sync/operational metadata remain notice-only.

## Secure storage contract

The existing `PrivateObjectStorageProvider` is reused.

Export namespace:

`private/data-access-export/v1/<opaque-artifact-reference>.json`

The key is non-identifying and contains no owner ID or export request reference. No public object URL or signed public GET URL exists in this source boundary.

Lifecycle schema version 1:

- `pending_storage`;
- `available`;
- `revoked`;
- `failed`;
- `deleted`.

Application retention is hard-capped at 24 hours. Provider deletion proof remains separately blocked.

An export becomes `available` only after PUT metadata plus read-back content length and SHA-256 exactly match the generated artifact. Mismatch triggers best-effort deletion; cleanup failure remains explicit.

Read-time integrity is verified again before any future delivery body is returned.

## Download authorization contract

Default download grant TTL is 5 minutes; hard maximum is 15 minutes.

The raw token is random, returned once, and is not part of the durable persistence shape. Persistent grant state contains only its hash, artifact reference, owner ID and bounded timestamps.

The raw token is deliberately not an owner-independent bearer credential. Authorization requires both:

- the matching authenticated owner session;
- the matching unexpired/unrevoked grant token.

Wrong owner/artifact/token, expiry, revocation or unavailable lifecycle blocks before private object storage is read.

The route-ready `data-access-export-delivery.ts` coordinator performs authorization first and integrity-checked storage read second. It returns no object URL/key, provider error, audit request reference or token hash.

## Operational retention

`data_access_export_artifacts` is registered in `operational-retention-registry.ts` as:

- private account-scoped external bytes;
- `record_expiry`;
- `account_scoped_cleanup_required`;
- activation blocked.

The production blocker is not removed by source expiry. Durable lifecycle/grant state, cleanup execution and exact selected-provider lifecycle/deletion evidence still do not exist.

## Still fail closed

Do not infer product availability from this contract:

- default `createApp()` does not compose the export route;
- `/prepare` still ends new/replayed requests with `409 DATA_EXPORT_NOT_AVAILABLE`;
- `/prepare` does not invoke execution, artifact generation or storage;
- no PostgreSQL artifact/grant tables exist yet;
- no cleanup worker/scheduler exists;
- no storage provider is selected or activated;
- no real object write/download route exists;
- no mobile export UI exists;
- no deployment or production migration has been performed.

## Current continuation boundary

After this secure-storage/delivery source contract is exact-head green and merged, the next package should be **durable export artifact/grant metadata persistence plus deterministic cleanup selection**.

Required next-package properties:

1. owner-scoped PostgreSQL artifact lifecycle rows;
2. owner-scoped grant rows with hash-only token persistence;
3. account deletion cascade for metadata;
4. bounded expiry/revocation selection;
5. concurrency-safe cleanup claim/retry;
6. external deletion success recorded only after provider confirmation;
7. failed cleanup remains visible/retryable;
8. response-loss/concurrency behavior tested;
9. Drizzle schema/migration generated consistently;
10. exact migration/schema evidence in PostgreSQL CI.

Keep route composition, actual provider credentials/object writes and production execution outside that persistence package.

After durable state, a later separately reviewed package may compose generation → storage → status/download HTTP behavior while keeping default production composition fail closed until explicitly approved.

## Other blockers

P9-B3 provider/environment retention evidence remains externally blocked until exact selected environments can prove lifetime/access/deletion/failure/account-deletion behavior.

P9-C analytics/crash/performance/attribution/advertising collection remains disabled pending policy, provider, persistence, disclosure, localization/accessibility and consent decisions.

## Validation required

For this source-only contract slice:

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- exact-head Backend CI success.

No schema/migration change is part of this slice.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, activate a storage/provider environment, schedule workers, expose the export route, perform real object writes/deletion, access production data, publish OTA/EAS, run native release actions, or activate production without a direct request.
