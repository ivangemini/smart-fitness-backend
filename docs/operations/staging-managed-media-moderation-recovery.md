# Exact-Owner Managed-Media Moderation Recovery

## Purpose

This P6 source slice adds an exact-owner recovery boundary for one known expired managed-media moderation processing lease.

The existing moderation worker retains its bounded global recovery method for normal worker operations. Synthetic staging evidence must not call that method because its `listExpiredProcessing` selection can include unrelated staging rows. This slice instead performs one owner-scoped read and reuses the existing row-level compare-and-set recovery operation.

It does not execute a real staging/provider request in CI, deploy a backend or worker, change worker schedules, mutate credentials or infrastructure, enable a public capability, run migrations outside CI, build/install a native application, publish OTA/EAS, or activate production.

## Service sequence

```text
exact owner ID + exact asset ID
→ owner-scoped getOwnedById
→ return exact recovered replay when already quarantined/worker_lease_expired
→ require processing state
→ require processing token
→ require processing lease timestamp
→ require lease expired at injected now
→ existing recoverExpired row CAS
→ if CAS lost, owner-scoped readback
→ accept only exact recovered stateVersion + 1 replay
→ otherwise bounded stale-result failure
```

The service does not list candidates and cannot select another owner's asset.

## Existing CAS reuse

`SocialMediaModerationRepository.recoverExpired` remains the only state transition implementation. Its write predicate already binds:

- asset ID;
- owner ID;
- `processing` state;
- expected state version;
- exact processing token.

The transition remains:

- state: `processing` → `quarantined`;
- state version: `n` → `n + 1`;
- reason: `worker_lease_expired`;
- processing token: cleared;
- processing lease expiry: cleared;
- moderation decision: still absent.

No lifecycle state, reason code, persistence column, route, DTO, retry policy, retention policy, or worker policy is added or changed.

## Bounded service failures

The service exposes fixed error codes only:

- `SOCIAL_MEDIA_MODERATION_RECOVERY_ASSET_NOT_FOUND` — the owner-scoped asset does not exist;
- `SOCIAL_MEDIA_MODERATION_RECOVERY_NOT_READY` — the row is not exact expired processing;
- `SOCIAL_MEDIA_MODERATION_RECOVERY_STALE_RESULT` — the CAS was superseded and readback is not the exact expected recovered replay.

Raw database errors, processing tokens, lease timestamps, rows, owner IDs, and asset IDs are not added to public evidence.

## Operational adapter

The existing pre-enablement moderation operational adapter now exposes:

- `processOwnedAsset(ownerId, assetId)`;
- `recoverExpiredOwnedAsset(ownerId, assetId)`;
- `getOwnedAsset(ownerId, assetId)`;
- `verifyCapabilitiesDisabled()`.

All owner/asset operations pass through the same UUID validation and exact synthetic-owner binding before invoking processing, recovery, or repository access. Results reuse the existing owner DTO conversion.

The configured moderation runtime creates the recovery service from the same database pool already used by the upload and moderation processing adapters. It does not create a second pool or provider runtime.

## Recovery evidence core

The evidence schema is:

`smart-fitness.staging-managed-media-moderation-recovery-evidence.v1`

The deterministic core verifies:

1. released public capabilities are disabled before recovery;
2. the exact owner/asset expired-processing lease recovers;
3. a second exact recovery call is an idempotent replay;
4. owner-scoped readback matches the recovered DTO;
5. released public capabilities remain disabled afterward.

Recovered DTO invariants include:

- exact leased asset ID and type;
- `quarantined` state;
- `worker_lease_expired` reason;
- state version greater than the expired processing lease version;
- validated private source still present;
- no moderation result;
- no public descriptor;
- no deletion;
- original quarantine timestamp present.

Evidence contains only approved plan metadata, fixed phase outcomes, and aggregate booleans. It excludes owner IDs, asset IDs, processing tokens, lease timestamps, source hashes, media, OCR text, provider payloads, object keys, signed scope, database rows, and raw exceptions.

## Deterministic coverage

Offline tests cover:

- exact expired-processing CAS success;
- already recovered replay without another write;
- concurrent CAS winner accepted only as exact `stateVersion + 1` replay;
- owner-scoped not-found;
- wrong state, missing token, missing lease, and unexpired lease rejection;
- stale CAS race rejection;
- exact-owner adapter binding and malformed identity rejection;
- runtime reuse of one database pool and one recovery service;
- recovery, replay, owner readback, and capability checks;
- invalid recovered state, replay drift, owner-read drift, raw-error redaction, and capability regression.

## Explicitly out of scope

This slice does not create a synthetic expired-processing lease or compose recovery into the full auth/quarantine/moderation lifecycle. That requires a separately bounded test-only staging preparation contract that can place only the known synthetic-owned asset into expired processing without invoking a global scan.

Also out of scope:

- derivative delivery and delivery recovery;
- immutable delivery observation;
- stale upload expiry;
- cleanup-worker evidence;
- worker-order execution;
- password-reset staging evidence;
- real provider-backed non-production execution.
