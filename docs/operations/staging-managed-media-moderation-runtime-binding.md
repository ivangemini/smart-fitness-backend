# Staging Managed-Media Moderation Runtime Binding

## Purpose

This source-only P6 slice binds the existing exact-owner moderation processing scenario to the configured backend runtime without enabling public uploads or making a provider call during construction or CI.

It prepares one production-shaped staging resource boundary for later authorized execution. It does not perform staging execution, provider calibration, worker scheduling, deployment, credential mutation, capability enablement, or production activity.

## Sequence

```text
validated staging smoke plan
+ exact confirmation contract
+ production-shaped environment
→ load strict backend configuration
→ require S3-compatible private storage configuration
→ create provider runtime
→ require private storage, classifier, and OCR configured + ready
→ require every public provider-backed capability locally disabled
→ verify released remote capabilities disabled
→ open configured database
→ create OCR text-moderation orchestrator
→ create bounded SocialMediaModerationWorker
→ bind one synthetic owner through the operational adapter
→ exact-owner process/read operations only
→ mandatory database close
```

Runtime construction does not read a synthetic media object and does not invoke classifier, OCR, storage, or content-moderation provider operations. Those calls occur only if a separately authorized composed scenario invokes the returned exact-owner adapter.

## Readiness requirements

The binding fails closed unless all of the following are true:

- `NODE_ENV=production` for production-shaped staging validation;
- private object storage uses the `s3_compatible` selector;
- public Social media uploads remain disabled;
- password-reset delivery remains disabled;
- private object storage is configured and ready but not enabled publicly;
- media classifier is configured and ready but not enabled publicly;
- OCR is configured and ready but not enabled publicly;
- all released provider-backed capability DTOs report `enabled: false` locally;
- the released staging API independently verifies all provider-backed capabilities disabled.

Credentials are consumed only through the existing strict environment loader and provider factories. They are not returned by the runtime, written to evidence, or included in errors by this boundary.

## Exact-owner operational adapter

The operational adapter is created for one validated synthetic owner UUID. Every processing and readback call must repeat that exact owner UUID and provide a valid asset UUID.

It exposes only:

- `verifyCapabilitiesDisabled()`;
- `processOwnedAsset(ownerId, assetId)`;
- `getOwnedAsset(ownerId, assetId)`.

Processing delegates only to `SocialMediaModerationWorker.processOwnedAsset`. It never calls `processReadyBatch`, so it cannot select an unrelated ready asset.

Readback uses the existing owner-scoped upload repository and released owner DTO conversion. Missing rows, invalid identities, and owner drift fail with bounded generic errors.

## Provider and policy reuse

The binding reuses the same source boundaries as the released moderation worker entrypoint:

- configured private object storage from `ProviderRuntime`;
- configured classifier and OCR providers from `ProviderRuntime`;
- `ContentModerationOrchestrator` for OCR text moderation;
- bounded provider attempt and timeout values from strict configuration;
- `createSocialMediaModerationWorker` for normalization, moderation policy, persistence, and replay behavior.

No second provider client, storage path, moderation policy, lifecycle transition, DTO, route, or persistence contract is introduced.

## Resource cleanup

The configured database is opened only after local and remote readiness checks pass. If text-moderation, worker, or adapter resource construction throws, the pool is closed before the error escapes. Successful callers receive one explicit `close()` method.

## Deterministic coverage

Offline tests verify:

- production-shaped configuration requirements;
- configured-ready storage/classifier/OCR requirements;
- local and remote disabled-capability checks before database access;
- exact provider, worker, timeout, and attempt binding;
- exact synthetic-owner adapter binding;
- owner drift and malformed identity rejection before processing/readback;
- owner-scoped DTO conversion and missing-row failure;
- database cleanup after post-open construction failure.

Injected fixtures retain no credentials, media bytes, signed URLs, object keys, hashes, provider payloads, OCR text, raw database rows, or dynamic owner/asset identifiers in evidence.

## Remaining P6 work

This slice does not complete managed-media staging evidence. Separate bounded work still includes:

- composing this configured runtime with the quarantine lease and exact-owner processing core;
- an exact-owner expired-processing recovery contract and implementation;
- derivative-delivery processing and recovery;
- immutable delivery observation;
- stale-upload expiry and cleanup-worker evidence;
- authorized worker-order composition;
- password-reset staging composition;
- real provider-backed non-production evidence under direct authorization.

Global moderation processing and recovery batches remain intentionally outside exact-owner synthetic scenarios because they may select unrelated staging assets.
