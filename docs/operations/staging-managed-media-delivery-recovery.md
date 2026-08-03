# Exact-Owner Managed-Media Delivery Recovery

## Purpose

This P6 source slice adds an exact-owner recovery boundary for one known expired derivative-delivery processing lease. It scopes the existing immutable-prefix cleanup and row-level recovery compare-and-set to one validated synthetic owner and asset.

It does not call global ready or expired-processing selection. It does not execute a real staging/provider request in CI, deploy a backend or worker, schedule work, change credentials or infrastructure, enable a public capability, run migrations outside CI, build/install a native application, publish OTA/EAS, or activate production.

## Recovery sequence

```text
exact owner ID + exact asset ID
→ owner-scoped getOwnedById
→ return stable replay when already quarantined/worker_lease_expired
→ require processing state
→ require processing token
→ require processing lease expired at injected now
→ require no public descriptor
→ require moderation allow or manual-review allow
→ delete exact immutable asset prefix
→ existing recoverExpired row CAS
→ if CAS lost, owner-scoped readback
→ accept only exact recovered stateVersion + 1 replay
→ otherwise bounded stale-result failure
```

The service never lists candidates and cannot select another owner's asset.

## Existing cleanup and CAS reuse

The service reuses:

- `buildManagedMediaAssetPrefix(assetId)`;
- `ManagedMediaDeliveryProvider.deleteImmutableObjectsByPrefix`;
- `SocialMediaDeliveryRepository.getOwnedById`;
- `SocialMediaDeliveryRepository.recoverExpired`.

The row-level recovery CAS remains bound to:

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
- public descriptor: absent.

No lifecycle state, reason code, persistence column, route, DTO, delivery key format, moderation policy, retry policy, retention policy, or cleanup policy is added or changed.

## Ordering

Immutable prefix cleanup occurs before the existing recovery CAS, matching the released delivery worker recovery behavior. The row remains `processing` until prefix cleanup succeeds, so a cleanup failure leaves the lease recoverable and does not publish a quarantined retry state with stale partial immutable objects.

The service returns an already recovered `worker_lease_expired` row without deleting the prefix again or changing its state version. This provides stable replay after successful cleanup and CAS.

A concurrent CAS winner is accepted only when owner-scoped readback is the exact expected recovered state version. Any other race fails with a bounded stale-result code.

## Bounded failures

The service exposes fixed error codes only:

- `SOCIAL_MEDIA_DELIVERY_RECOVERY_ASSET_NOT_FOUND`;
- `SOCIAL_MEDIA_DELIVERY_RECOVERY_NOT_READY`;
- `SOCIAL_MEDIA_DELIVERY_RECOVERY_PROVIDER_UNAVAILABLE`;
- `SOCIAL_MEDIA_DELIVERY_RECOVERY_STALE_RESULT`.

Raw provider errors, credentials, processing tokens, lease timestamps, object keys, deleted-object counts, database rows, owner IDs, and asset IDs are not included in aggregate evidence.

## Operational adapter and runtime

The exact-owner delivery operational adapter now exposes:

- `processOwnedAsset(ownerId, assetId)`;
- `recoverExpiredOwnedAsset(ownerId, assetId)`;
- `getOwnedAsset(ownerId, assetId)`;
- `verifyCapabilitiesDisabled()`.

All owner/asset calls pass through the same UUID validation and exact synthetic-owner binding.

The configured delivery runtime creates the recovery service from the same database pool and immutable-delivery provider already used by derivative processing. It does not create a second provider client or database pool.

## Recovery evidence

The evidence schema is:

`smart-fitness.staging-managed-media-delivery-recovery-evidence.v1`

The deterministic core verifies:

1. released public capabilities are disabled before recovery;
2. exact-owner immutable-prefix cleanup and row recovery succeed;
3. a second exact recovery call returns an identical stable replay;
4. owner-scoped readback matches the recovered DTO;
5. released public capabilities remain disabled afterward.

Recovered DTO invariants include:

- exact leased asset ID and type;
- `quarantined` state;
- `worker_lease_expired` reason;
- state version greater than the expired delivery lease version;
- validated source retained;
- moderation decision `allow`;
- no public descriptor;
- no deletion;
- original quarantine timestamp retained.

Evidence contains only approved plan metadata, fixed step outcomes, aggregate booleans, and timestamps. It excludes owner IDs, asset IDs, processing tokens, lease timestamps, object keys, source/variant hashes, immutable URLs, media, provider payloads, database rows, and raw exceptions.

## Deterministic coverage

Offline tests cover:

- exact immutable-prefix cleanup before recovery CAS;
- stable already-recovered replay without another cleanup;
- exact concurrent-CAS replay;
- owner-scoped not-found;
- wrong state, missing token, missing/unexpired lease, existing descriptor, and unapproved moderation rejection;
- manual-review allow;
- cleanup-provider failure before row transition;
- stale CAS race rejection;
- exact-owner adapter binding and malformed identity rejection;
- one runtime/provider/database pool shared across processing and recovery;
- recovery, replay, owner readback, capability checks, drift, and raw-error redaction.

## Remaining work

This slice does not create an expired delivery lease or compose delivery recovery into the full synthetic auth/quarantine/moderation lifecycle. Separate bounded work remains for:

- exact-owner bounded delivery-lease preparation;
- delivery recovery composition and mandatory cleanup;
- composition of configured moderation allow into delivery processing;
- immutable delivery observation;
- real authorized non-production evidence.
