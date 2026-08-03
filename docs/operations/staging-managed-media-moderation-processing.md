# Staging Managed-Media Moderation Processing Core

## Purpose

This source slice composes the callback-form private-quarantine lease with one exact owner-scoped moderation processing scenario. It verifies processing, idempotent replay, owner readback, public capability disablement, and cleanup compatibility without running a global worker batch or making a real provider call in CI.

It does not prove classifier or OCR quality, provider latency, quota, regional availability, worker scheduling, recovery, immutable delivery, public rendering, or production readiness.

## Sequence

```text
validated synthetic owner
+ replay-verified quarantined asset lease
→ capabilities disabled
→ processOwnedAsset(ownerId, assetId)
→ strict processed owner DTO validation
→ replay processOwnedAsset(ownerId, assetId)
→ exact replay equality
→ owner-scoped readback
→ exact readback equality
→ capabilities still disabled
→ quarantine lease refreshes cleanup CAS
→ mandatory deletion and deletion replay
```

The processing core never calls `processReadyBatch`. It accepts only an injected exact-owner adapter and therefore cannot select or mutate unrelated staging assets.

## Processing invariants

A passing result requires:

- the processed asset ID and asset type to match the quarantine lease;
- a strictly greater state version than the quarantined lease;
- an authoritative validated private source;
- a non-null strict moderation DTO;
- no public descriptor;
- no deletion marker;
- preserved quarantine timestamp;
- exact decision-to-state mapping:
  - `allow` → `quarantined`, no state reason;
  - `review_required` → `review_required`, `moderation_review_required`;
  - `reject` → `rejected`, `moderation_rejected`;
- a second exact owner-scoped processing call to return the same strict DTO;
- an exact owner-scoped read to return the same strict DTO;
- all released provider-backed public capabilities to remain disabled before and after processing.

Any malformed response, identity drift, asset-type drift, non-incremented version, inconsistent decision/state/reason, replay drift, readback drift, capability regression, or thrown adapter error produces fixed failed evidence.

## Cleanup CAS refresh

Moderation processing normally advances the asset state version through claim and completion. The quarantine lease therefore refreshes the exact owner asset once after the callback and before its first mandatory deletion.

If the refreshed DTO matches the leased asset, deletion uses the current state version. Deletion replay retains the original smoke replay input so the existing idempotency contract remains verified.

If the refresh fails or is malformed, the lease falls back to the original deletion input. The existing smoke core then retains responsibility for its one bounded cleanup attempt. Callback errors remain redacted and cannot suppress cleanup.

## Evidence

The moderation processing evidence includes only:

- fixed schema and scenario identifiers;
- staging target, change ID, exact backend SHA, API hostname, and synthetic namespace;
- bounded timestamps;
- fixed step outcomes;
- capability, processing, replay, and owner-read booleans;
- one fixed decision category: `allow`, `review_required`, `reject`, or `not_observed`;
- an optional fixed failure stage.

It excludes:

- owner and asset IDs;
- auth credentials and tokens;
- fixture bytes and paths;
- signed URLs, headers, and object keys;
- source and normalized hashes;
- classifier categories and OCR text;
- provider/model identifiers and raw payloads;
- database rows and raw exceptions.

## Integration boundary

The scenario adapter contains only:

- `verifyCapabilitiesDisabled()`;
- `processOwnedAsset(ownerId, assetId)`;
- `getOwnedAsset(ownerId, assetId)`.

The existing `SocialMediaModerationWorker.processOwnedAsset` is the intended exact-owner processing implementation. A later runtime-binding slice may inject it with configured private storage, classifier, OCR, text moderation, and database dependencies after provider readiness is confirmed.

The global `processReadyBatch` and `recoverExpiredProcessing` methods remain outside this slice because they can select unrelated staging assets. Recovery requires a separately designed exact-owner operational boundary.

## Remaining work

Subsequent P6 slices still need:

- configured moderation runtime binding;
- one exact-owner expired-processing recovery operation;
- bounded processing/recovery polling where asynchronous execution is selected;
- derivative delivery processing and recovery;
- immutable delivery observation;
- stale-upload expiry and cleanup-worker evidence;
- authorized worker-order evidence;
- password-reset staging composition;
- real provider-backed non-production evidence under direct authorization.
