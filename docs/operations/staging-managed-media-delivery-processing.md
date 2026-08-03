# Exact-Owner Managed-Media Delivery Processing

## Purpose

This P6 source slice exposes the existing derivative-delivery worker through one exact-owner staging adapter and verifies delivery processing, idempotent replay, owner readback, immutable descriptor shape, and disabled public capabilities through a fixed aggregate evidence contract.

It does not execute a real staging/provider request in CI. It does not add a configured runtime binding, create provider accounts or credentials, deploy a backend or worker, schedule work, enable a public capability, run migrations outside CI, build/install a native application, publish OTA/EAS, or activate production.

## Existing worker reuse

The slice reuses `SocialMediaDeliveryWorker.processOwnedAsset(ownerId, assetId)` unchanged.

That worker already performs:

```text
owner-scoped asset read
→ approved moderation-master prerequisite
→ exact owner/asset delivery claim CAS
→ stale delivery-prefix cleanup
→ private normalized-master read + hash/metadata validation
→ deterministic bounded derivative generation
→ owner-opaque content-hashed immutable writes
→ public descriptor validation
→ exact claim completion CAS
→ approved-origin cleanup
→ approved replay without duplicate immutable writes
```

No global `listReady`, `processReadyBatch`, `listExpiredProcessing`, or `recoverExpiredProcessing` operation is used by this staging evidence core.

## Exact-owner operational adapter

`createStagingManagedMediaDeliveryOperationalAdapter` is constructed for one validated synthetic owner UUID and exposes only:

- `verifyCapabilitiesDisabled()`;
- `processOwnedAsset(ownerId, assetId)`;
- `getOwnedAsset(ownerId, assetId)`.

Every owner/asset call repeats UUID validation and requires the exact bound owner before worker or repository access. Processing delegates only to `processOwnedAsset`. Readback uses the existing owner-scoped upload repository and released owner DTO conversion.

The adapter introduces no route, provider client, storage path, delivery key format, descriptor, lifecycle state, persistence field, moderation policy, retry policy, retention policy, or cleanup policy.

## Evidence sequence

```text
strict plan + exact confirmation
→ capabilities disabled before processing
→ exact-owner delivery processing
→ exact-owner processing replay
→ exact-owner readback
→ capabilities disabled after processing
→ fixed aggregate evidence
```

The processing input contains only the known synthetic owner and one moderated asset lease identity:

- asset ID;
- asset type;
- pre-delivery state version.

## Delivered-asset invariants

The strict released owner DTO must show:

- exact leased asset ID and asset type;
- `approved` state;
- no state-reason code;
- state version greater than the moderated lease version;
- validated source metadata retained;
- moderation decision `allow`;
- non-null strict public descriptor;
- descriptor asset ID/type matching the lease;
- the bounded four-variant set required by the descriptor schema;
- no deletion;
- an existing quarantine timestamp.

The descriptor schema independently verifies:

- positive bounded dimensions;
- consistent aspect ratio;
- a bounded placeholder;
- exact avatar or workout-post variant names;
- JPEG content hashes;
- HTTPS owner-opaque immutable managed-media paths.

## Replay behavior

A second `processOwnedAsset` call must return the exact same released owner DTO. The underlying worker already returns an approved asset without another derivative write and retries approved-origin cleanup only when required.

Owner-scoped readback must match the same DTO exactly. Any state-version, descriptor, URL, hash, timestamp, moderation, or lifecycle drift fails the bounded phase.

## Evidence contract

The evidence schema is:

`smart-fitness.staging-managed-media-delivery-processing-evidence.v1`

It contains only:

- approved plan metadata;
- fixed scenario and timestamps;
- bounded overall outcome/failure stage;
- disabled-capability result;
- processing, descriptor, replay, and owner-read booleans;
- aggregate variant count;
- fixed per-step outcomes.

It excludes owner IDs, asset IDs, processing tokens, lease timestamps, source hashes, variant hashes, immutable URLs, object keys, media bytes, provider payloads, database rows, request/response bodies, and raw exceptions.

## Deterministic coverage

Offline tests cover:

- exact-owner adapter processing/readback binding;
- owner drift and malformed identity rejection before access;
- missing owner row failure;
- exact processing/replay/readback success;
- strict descriptor and bounded variant validation;
- replay drift and owner-read drift;
- capability disablement before and after delivery;
- raw-error redaction and identifier/hash/hostname exclusion.

## Remaining work

This slice does not construct the configured storage/delivery runtime or create the moderated synthetic asset. Separate bounded work remains for:

- configured-ready delivery runtime binding while public capabilities stay disabled;
- composition after exact-owner moderation allow;
- exact-owner bounded delivery-lease preparation;
- exact-owner expired-delivery recovery and replay;
- immutable delivery observation;
- mandatory cleanup through the full synthetic auth/media lease;
- real authorized non-production evidence.
