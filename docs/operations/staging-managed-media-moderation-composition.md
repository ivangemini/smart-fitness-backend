# Staging Managed-Media Moderation Composition

## Purpose

This P6 source slice composes the existing production-shaped moderation runtime, synthetic auth/session lease, replay-verified private-quarantine lease, and exact-owner moderation processing core into one bounded resource-owning scenario.

It does not execute a real staging or provider request in CI. It does not deploy a backend, start or schedule a worker, mutate credentials or infrastructure, enable a public capability, build/install a native application, publish OTA/EAS, or activate production.

## Composition sequence

```text
strict staging plan + exact confirmation
→ configured moderation runtime resources
→ storage/classifier/OCR readiness with public capabilities disabled
→ synthetic auth/session lease
→ one owner-scoped private-quarantine upload adapter
→ replay-verified quarantined asset lease
→ one owner-scoped moderation processing adapter
→ exact-owner processing
→ exact-owner processing replay
→ exact-owner readback
→ refreshed-CAS mandatory deletion and deletion replay
→ synthetic account deletion and refreshed-session rejection
→ configured resource close
→ fixed aggregate evidence
```

The scenario uses one provider runtime and one database pool for both the quarantine and moderation adapters. It does not create a second provider client, database pool, upload service, moderation worker, lifecycle, DTO, route, policy, or persistence contract.

## Runtime extension

`StagingManagedMediaModerationRuntime` now exposes two factories over the same configured resources:

- `createUploadAdapter(syntheticOwnerId)` creates the existing internal pre-enablement upload adapter;
- `createAdapter(syntheticOwnerId)` creates the existing exact-owner moderation adapter.

Both factories:

- bind one validated synthetic owner;
- reuse the same configured private storage and database;
- reuse the same disabled-capability verifier;
- keep public uploads and all other provider-backed capabilities disabled;
- expose no global worker batch or recovery selection.

The upload factory additionally reuses the existing image validator and optional immutable-delivery provider. The moderation factory reuses the existing classifier, OCR, text-moderation orchestrator, and `SocialMediaModerationWorker`.

## Resource ownership

The composition owns the configured runtime resource bundle returned by `createStagingManagedMediaModerationRuntimeResources`.

Resource behavior:

- no runtime preparation occurs before strict plan parsing and exact confirmation;
- unready storage, classifier, OCR, or capability state fails before auth/media work;
- the database pool closes after success;
- the database pool closes after runtime-readiness failure when resources exist;
- the database pool closes after auth, quarantine, moderation, callback, or cleanup failure;
- a close failure becomes the final bounded `runtime_close` failure stage;
- raw close errors are not included in evidence.

## Lease nesting

The synthetic owner is available only inside `withSyntheticSession`.

Inside that callback:

1. the owner UUID is validated;
2. the owner-scoped upload adapter creates the quarantine lease provider;
3. the quarantine lease verifies create/complete/read replays before exposing the asset;
4. only the leased asset ID is passed to the owner-scoped moderation adapter;
5. moderation processing, replay, and owner readback are verified;
6. the quarantine lease refreshes the current state version before mandatory deletion;
7. the auth lease continues to synthetic account deletion and session-revocation verification.

No owner ID or asset ID is returned in composition evidence.

## Evidence contract

The evidence schema is:

`smart-fitness.staging-managed-media-moderation-composition-evidence.v1`

It contains only:

- target environment, approved change ID, exact backend SHA, trusted API hostname, and synthetic fixture namespace;
- fixed scenario and timestamps;
- fixed overall outcome and bounded failure stage;
- aggregate runtime readiness and close outcomes;
- aggregate auth/account-cleanup outcomes;
- aggregate quarantine/deletion/replay/cleanup outcomes;
- aggregate moderation processing/replay/readback outcomes and normalized decision class.

It excludes:

- credentials, secrets, tokens, passwords, email, owner IDs, asset IDs, session IDs, device IDs, idempotency keys, signed URLs, signed headers, object keys, hashes, media bytes, OCR text, provider payloads, request/response bodies, database rows, and raw exceptions.

## Failure stages

- `runtime` — resource preparation failed or the configured runtime did not remain ready and disabled;
- `auth` — the synthetic auth scenario, account deletion, or session-revocation verification failed;
- `media` — private-quarantine lifecycle, callback entry, deletion, replay, or cleanup failed;
- `moderation` — exact-owner processing, processing replay, owner readback, or capability verification failed;
- `runtime_close` — configured resource cleanup failed.

Earlier phase detail remains in nested aggregate evidence, but a close failure is the final overall failure stage because resource cleanup is mandatory.

## Deterministic coverage

Offline tests inject every runtime, auth, lease, processing, clock, and close dependency. They cover:

- successful ordered composition through resource close;
- exact owner/asset handoff;
- invalid confirmation before runtime preparation;
- runtime preparation failure with raw-error redaction;
- configured runtime readiness failure with resource close;
- synthetic auth/account cleanup failure;
- quarantine/media failure separated from moderation failure;
- resource-close failure as the final bounded stage;
- evidence exclusion of owner IDs, asset IDs, signed hostnames, secret names, and raw errors;
- one configured runtime shared across the upload and moderation adapter factories.

## Explicitly out of scope

This slice does not add or change:

- the existing managed-media CLI or external input-file contract;
- real staging/provider execution;
- global moderation processing or recovery;
- exact-owner expired-processing recovery;
- derivative delivery or delivery recovery;
- immutable delivery observation;
- upload expiry or cleanup-worker evidence;
- worker scheduling/order execution;
- password-reset staging evidence;
- public capability enablement.

The next safe P6 source slice is an exact-owner expired-processing recovery contract. Global `recoverExpiredProcessing` remains prohibited for synthetic evidence because it may select unrelated staging rows.
