# Staging Managed-Media Delivery Recovery Composition

Updated: 2026-08-04

## Purpose

This source-only composition connects the existing synthetic authentication, private-quarantine, moderation, derivative-delivery lease preparation, and exact-owner recovery boundaries for one known synthetic-owned managed-media asset.

It is designed for future explicitly authorized non-production evidence while all public provider-backed capabilities remain disabled. CI remains deterministic and offline and performs no real provider or staging request.

## Ordered lifecycle

The composition executes one bounded lifecycle:

```text
configured composition runtime
→ synthetic account and authenticated session lease
→ private signed upload, completion, replay, and owner readback
→ exact-owner moderation processing and replay
→ require automatic moderation decision allow
→ exact-owner delivery claimOwned processing lease
→ bounded wait for that exact future lease to expire naturally
→ exact immutable-prefix cleanup and row-level recovery CAS
→ stable recovery replay and owner readback
→ private asset deletion and replay
→ synthetic account deletion and session-revocation verification
→ configured database resource close
→ fixed aggregate evidence
```

The quarantine lease owns asset cleanup. The auth/session lease owns account deletion and session-revocation verification. The composition runtime owns one provider runtime and one database pool and closes the pool on success, bounded failure, and construction failure after database creation.

## Unified runtime boundary

The dedicated composition runtime creates upload, moderation, and delivery adapters from:

- one production-shaped `AppConfig`;
- one `ProviderRuntime`;
- one database pool and repository database handle;
- one configured private object-storage provider;
- one configured immutable-delivery provider;
- the configured classifier and OCR providers;
- one image validator and text moderation orchestrator;
- the existing moderation worker/recovery/preparation services;
- the existing delivery worker/recovery/preparation services.

Runtime creation requires:

- `NODE_ENV=production`;
- `PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible`;
- `IMMUTABLE_MEDIA_DELIVERY_PROVIDER=s3_compatible`;
- private storage, classifier, OCR, and immutable delivery configured and ready while disabled;
- all released provider-backed capabilities disabled locally and through the capability endpoint;
- social-media upload and password-reset delivery capability flags disabled.

Construction does not upload, read, classify, OCR, deliver, delete, or recover an object.

## Exact-owner and bounded-wait rules

Every adapter is bound to the UUID of the synthetic account created by the auth/session lease. Owner drift and malformed asset identity fail before worker or repository access.

Delivery preparation uses the existing `getOwnedById` and `claimOwned` compare-and-set for the exact owner and asset. The lease is created in the future and bounded between 30 seconds and 15 minutes. The composition never backdates a lease to manufacture expiry.

The wait dependency receives only the exact `leaseExpiresAt` returned by preparation. The default wait:

- calculates the remaining delay from the current clock;
- adds one millisecond so the lease is strictly expired;
- rejects a non-finite delay;
- rejects a delay above 15 minutes plus one second;
- can be injected in deterministic tests.

Recovery then reuses the existing exact-owner immutable-prefix cleanup and row-level `recoverExpired` compare-and-set. It never lists expired rows or selects unrelated staging work.

## Moderation gate

Derivative-delivery preparation begins only after the existing moderation-processing evidence confirms:

- processing passed;
- public capabilities remained disabled;
- stable processing replay;
- exact owner readback;
- automatic moderation decision `allow`.

`review_required`, `reject`, malformed evidence, provider failure, or replay/readback failure stops before delivery claim.

## Aggregate evidence

Evidence schema:

`smart-fitness.staging-managed-media-delivery-recovery-composition-evidence.v1`

The evidence contains only fixed aggregate fields for:

- runtime readiness and resource close;
- auth outcome, account deletion, and session revocation;
- private-media lifecycle, replay, and asset deletion;
- moderation processing and decision class;
- delivery lease preparation and expiry observation;
- immutable-prefix cleanup, recovery, replay, and owner readback;
- one bounded failure stage.

Evidence does not contain:

- owner or asset identifiers;
- session or processing tokens;
- lease timestamps;
- object keys, hashes, immutable URLs, signed URLs, media bytes, or provider payloads;
- raw database rows or raw exceptions;
- credentials, secrets, or environment values.

## Failure stages

The composition reports only:

- `runtime`;
- `auth`;
- `media`;
- `moderation`;
- `preparation`;
- `recovery`;
- `runtime_close`.

A resource-close failure becomes the final bounded failure stage. Raw underlying exceptions are not copied into evidence.

## Prohibited selection paths

The composition does not call:

- `listReady`;
- `processReadyBatch`;
- `listExpiredProcessing`;
- `recoverExpiredProcessing`;
- any other global candidate, batch, or recovery method capable of selecting unrelated rows.

## Deterministic validation

Offline tests inject:

- configured runtime factories;
- auth/session and quarantine lease providers;
- moderation evidence;
- delivery preparation result;
- clock and monotonic clock;
- lease wait;
- recovery evidence;
- resource close and failure paths.

Coverage includes success ordering, exact adapter/runtime sharing, invalid confirmation, runtime configuration/readiness failure, automatic-allow enforcement, preparation and wait failure, recovery failure, auth cleanup failure, resource-close failure, redaction, and provider/database construction cleanup.

## Explicitly out of scope

This slice does not change:

- persistence schema or migrations;
- public routes or DTOs;
- lifecycle states or reason codes;
- moderation policy;
- delivery object-key or descriptor contracts;
- retry, retention, expiry, or cleanup policy;
- provider accounts, credentials, buckets, CDN, DNS, sender domains, or infrastructure;
- deployment, worker scheduling, or capability state;
- native builds, device installation, OTA/EAS publication, or production activation.

Real non-production execution remains prohibited until the exact target, SHA, provider accounts, credentials, infrastructure, evidence destination, owners, stop criteria, and rollback plan are separately authorized.
