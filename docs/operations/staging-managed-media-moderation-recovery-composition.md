# Exact-Owner Moderation Recovery Composition

## Purpose

This P6 source slice prepares one known synthetic-owned managed-media asset as an expired moderation processing lease and composes the existing exact-owner recovery evidence through mandatory asset/account cleanup and configured resource close.

It does not call global moderation processing or recovery selection. It does not execute a real staging/provider request in CI, deploy a backend or worker, schedule work, change credentials or infrastructure, enable a public capability, run migrations outside CI, build/install a native application, publish OTA/EAS, or activate production.

## End-to-end sequence

```text
strict staging plan + exact confirmation
→ configured moderation runtime resources
→ storage/classifier/OCR ready while public capabilities remain disabled
→ synthetic auth/session lease
→ replay-verified exact-owner private-quarantine lease
→ exact-owner expired-processing preparation
→ exact-owner recovery
→ recovery replay
→ exact-owner readback
→ refreshed-CAS mandatory asset deletion and replay
→ synthetic account deletion and refreshed-session rejection
→ configured resource close
→ fixed aggregate evidence
```

The full composition uses one provider runtime and one database pool. The upload, preparation, recovery, and owner-read operations are bound to the same synthetic owner and exact leased asset.

## Exact-owner expired-processing preparation

`StagingManagedMediaModerationRecoveryPreparationService` uses only:

- owner-scoped `getOwnedById`;
- existing row-level `claimOwned` compare-and-set.

Preparation requires:

- an existing owner-scoped asset;
- `quarantined` state;
- no moderation decision;
- authoritative validated private source fields;
- the expected state version.

The service creates a bounded 30-second synthetic lease by setting:

- processing start: injected `now - lease duration - 1 ms`;
- lease expiry: injected `now - 1 ms`;
- a generated processing token retained only in persistence;
- state version: `n + 1` through the existing claim CAS.

The returned internal lease contains only asset ID, asset type, and state version. It never exposes the processing token, lease timestamp, source metadata, or database row in evidence.

A concurrent exact-owner claim is accepted only when owner-scoped readback is the exact next state version, remains `processing`, has an expired lease, has a processing token, has no moderation decision, and retains authoritative private source fields. Any other race fails with a bounded stale-result code.

## Global selection prohibition

Synthetic preparation and recovery never call:

- `processReadyBatch`;
- `listReady`;
- `listExpiredProcessing`;
- `recoverExpiredProcessing`.

Those operations may select unrelated staging rows. The composition uses only the exact owner/asset repository CAS methods.

## Runtime binding

The configured moderation runtime now constructs one preparation service from the same database pool used by:

- the private-quarantine upload adapter;
- the moderation processing worker;
- the exact-owner recovery service;
- owner-scoped readback.

The owner-bound moderation operational adapter exposes:

- `processOwnedAsset`;
- `prepareExpiredOwnedAsset`;
- `recoverExpiredOwnedAsset`;
- `getOwnedAsset`;
- `verifyCapabilitiesDisabled`.

Every owner/asset method passes through the same UUID validation and exact synthetic-owner binding.

## Composition evidence

The evidence schema is:

`smart-fitness.staging-managed-media-moderation-recovery-composition-evidence.v1`

It contains only:

- approved target, change ID, exact backend SHA, trusted hostname, and synthetic namespace;
- fixed scenario and timestamps;
- bounded overall outcome/failure stage;
- aggregate runtime readiness/close outcomes;
- aggregate auth/account cleanup outcomes;
- aggregate quarantine/deletion/replay/cleanup outcomes;
- aggregate expired-processing preparation outcome;
- aggregate recovery/replay/readback/capability outcomes.

It excludes credentials, tokens, passwords, email, owner IDs, asset IDs, processing tokens, lease timestamps, session/device IDs, idempotency keys, signed URLs/headers, object keys, hashes, media, OCR text, provider payloads, request/response bodies, database rows, and raw exceptions.

## Failure stages

- `runtime` — configured runtime preparation/readiness failed;
- `auth` — synthetic auth/session, account cleanup, or session revocation failed;
- `media` — quarantine lifecycle, callback, mandatory deletion, replay, or cleanup failed;
- `preparation` — exact-owner claim or lease binding failed;
- `recovery` — recovery core failed or threw after successful preparation;
- `runtime_close` — configured resource cleanup failed.

Resource-close failure is the final overall stage because closing the configured database pool is mandatory.

## Deterministic coverage

Offline tests cover:

- exact owner/asset expired claim and bounded timestamps;
- already-expired replay without another claim;
- exact concurrent-CAS replay;
- owner-scoped not-found;
- wrong state, existing moderation, missing source, and stale claim rejection;
- lease-duration bounds;
- operational adapter owner drift and malformed identity rejection;
- one runtime/database pool shared across upload, processing, preparation, and recovery;
- successful auth → quarantine → preparation → recovery → cleanup → close order;
- runtime, auth, media, preparation, recovery, and close failures;
- preparation/recovery binding drift;
- raw-error redaction and identifier exclusion.

## Remaining P6 work

The next source area is derivative delivery processing and exact-owner expired-delivery recovery. Immutable delivery observation, upload expiry, cleanup-worker evidence, worker-order composition, password-reset staging evidence, runbook consolidation, and real authorized non-production execution remain separate.
