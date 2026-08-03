# Staging Managed-Media Delivery Recovery Preparation

Updated: 2026-08-04

## Purpose

This source-only operation prepares one known synthetic-owned managed-media asset for exact-owner derivative-delivery lease-expiry recovery evidence.

It creates a normal future delivery processing lease through the existing owner/asset/state-version `SocialMediaDeliveryRepository.claimOwned` compare-and-set. It does not backdate a lease, select an arbitrary delivery candidate, wait for expiry, perform recovery, or execute a real staging/provider request.

Full resource-owning auth/quarantine/moderation/delivery recovery composition remains a separate slice.

## Boundaries

The preparation service accepts only:

- one validated owner UUID supplied by the synthetic lease boundary;
- one known asset UUID belonging to that owner;
- a `quarantined` asset with no processing token or lease;
- automatic media moderation decision `allow`;
- an existing normalized private JPEG moderation master with bounded metadata and hash fields present;
- no public delivery descriptor;
- no completed delivery timestamp.

The service never uses:

- `listReady`;
- `processReadyBatch`;
- `listExpiredProcessing`;
- `recoverExpiredProcessing`;
- any query capable of selecting unrelated staging rows.

The operational adapter validates that every call retains the exact synthetic owner binding before service or repository access.

## Lease rules

The configured synthetic delivery lease duration is bounded between 30 seconds and 15 minutes.

For a new claim:

1. read the exact owner/asset row;
2. validate delivery prerequisites;
3. capture injected `now`;
4. create a fresh processing token;
5. set `leaseExpiresAt = now + leaseMs`;
6. invoke the existing `claimOwned` compare-and-set;
7. accept only the exact next state version and bounded delivery-processing metadata.

The lease is not considered valid merely because its expiry is close to the current clock. Validation binds it to persisted transition metadata:

- `processingStartedAt` is finite and not later than the current injected clock;
- `deliveryStartedAt` exactly equals `processingStartedAt`;
- `processingLeaseExpiresAt - processingStartedAt` remains within 30 seconds and 15 minutes;
- delivery version is `1`;
- the processing token is present;
- approved normalized source prerequisites and an empty descriptor remain intact.

This permits deterministic replay after process restart, including a lease that has already expired naturally, while rejecting fabricated backdated or overlong processing rows.

## Concurrent claim replay

If the initial compare-and-set loses a race, the service reads the same owner/asset row again.

It accepts only the exact expected next state version with the same bounded processing invariants. Any other row produces the fixed stale-result error.

Stable replay does not create another processing token or advance the state version.

## Fixed errors

The service exposes only bounded operation errors:

- `STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_ASSET_NOT_FOUND`;
- `STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_NOT_READY`;
- `STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_STALE_RESULT`.

Provider payloads, processing tokens, object keys, hashes, owner/asset identifiers, raw database rows, and raw exceptions are not operation evidence.

## Runtime binding

The configured delivery runtime creates the preparation service from the same database resource used by exact-owner delivery processing and recovery.

Runtime construction:

- requires production-shaped S3-compatible private storage and immutable delivery configuration;
- requires both providers configured and ready while disabled;
- verifies released provider-backed capabilities remain disabled before database access;
- performs no object/provider operation by constructing the preparation service;
- closes the database if worker, preparation, recovery, or adapter construction fails.

## Deterministic validation

Offline tests inject:

- repository reads and claims;
- clock;
- processing-token generation;
- lease duration;
- configured runtime factories.

Coverage includes:

- exact owner/asset claim;
- future bounded lease construction;
- exact existing-processing replay;
- concurrent compare-and-set replay;
- owner-scoped not found;
- invalid moderation/source/descriptor/delivery prerequisites;
- malformed processing metadata;
- stale state-version races;
- lease duration limits;
- adapter owner drift and malformed identifiers;
- configured runtime wiring and resource close on construction failure.

CI remains fully offline and must make no real staging/provider request.

## Explicitly out of scope

This slice does not change:

- persistence schema or migrations;
- public routes or DTOs;
- social-media lifecycle states or reason codes;
- delivery object-key or descriptor contracts;
- moderation policy;
- retention, retry, or cleanup policy;
- provider accounts, credentials, buckets, CDN, DNS, deployment, or worker scheduling;
- capability state;
- native builds, device installation, OTA/EAS publication, or production activation.

The next independent slice may inject a bounded wait for the exact prepared lease and compose the existing exact-owner recovery core with mandatory synthetic asset/account/session/resource cleanup.
