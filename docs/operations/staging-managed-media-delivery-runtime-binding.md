# Configured Staging Managed-Media Delivery Runtime

## Purpose

This P6 source slice binds the exact-owner derivative-delivery processing adapter to the configured production-shaped private-storage and immutable-delivery runtime while every public provider-backed capability remains disabled.

Runtime construction performs no object read, derivative generation, immutable write, delivery-prefix deletion, staging mutation, or provider request. Those operations occur only if a separately authorized composed scenario invokes the returned exact-owner adapter.

It does not deploy a backend or worker, schedule work, change credentials or infrastructure, enable a capability, run migrations outside CI, build/install a native application, publish OTA/EAS, or activate production.

## Runtime sequence

```text
validated staging plan
→ strict production-shaped configuration
→ require S3-compatible private storage selector
→ require S3-compatible immutable delivery selector
→ create provider runtime
→ require private storage configured + ready + publicly disabled
→ require immutable delivery configured + ready + publicly disabled
→ require configured provider instances
→ require every provider-backed capability locally disabled
→ verify released staging capabilities disabled
→ open configured database
→ create existing SocialMediaDeliveryWorker
→ expose exact-owner adapter factory
→ explicit resource close
```

## Provider and worker reuse

The binding reuses:

- configured private object storage from `ProviderRuntime`;
- configured immutable media delivery provider from `ProviderRuntime`;
- `createSocialMediaDeliveryWorker`;
- the existing delivery repository;
- the existing deterministic derivative generator;
- the existing approved-origin cleanup service;
- the exact-owner staging delivery operational adapter;
- the released staging capability endpoint verifier.

No second storage client, delivery client, transformer, repository, cleanup service, key format, descriptor, lifecycle state, DTO, route, retry policy, retention policy, or cleanup policy is introduced.

## Readiness requirements

The binding fails closed unless all of the following are true:

- `NODE_ENV=production` for production-shaped staging validation;
- private object storage uses the `s3_compatible` selector;
- immutable media delivery uses the `s3_compatible` selector;
- public Social media uploads remain disabled;
- password-reset delivery remains disabled;
- private object storage is configured and ready but not enabled publicly;
- immutable media delivery is configured and ready but not enabled publicly;
- both configured provider instances exist;
- every released provider-backed capability reports `enabled: false` locally;
- the released staging API independently verifies every provider-backed capability disabled.

Configuration and provider factories consume credentials through the existing strict environment loader. Credentials are not returned by this runtime, written to evidence, or included in bounded errors.

## Exact-owner adapter factory

The runtime exposes one factory:

`createAdapter(syntheticOwnerId)`

The resulting adapter provides only:

- `verifyCapabilitiesDisabled()`;
- `processOwnedAsset(ownerId, assetId)`;
- `getOwnedAsset(ownerId, assetId)`.

Processing delegates only to the existing `SocialMediaDeliveryWorker.processOwnedAsset`; it never calls global ready-list or batch processing. Readback remains owner-scoped.

## Resource ownership

The database pool opens only after local and remote readiness checks pass.

- worker construction failure closes the pool before the error escapes;
- successful callers receive one explicit `close()` method;
- adapter construction remains lazy and does not invoke storage or delivery operations;
- raw construction errors are not added to staging evidence by this boundary.

## Deterministic coverage

Offline tests inject configuration, provider runtime, capability verification, database resources, worker, adapter, and close behavior. They cover:

- production-shaped selector requirements;
- configured-ready storage and immutable delivery requirements;
- provider-instance requirements;
- local and remote disabled-capability checks before database access;
- exact storage/delivery/worker binding;
- exact synthetic-owner adapter binding;
- callback capability verification;
- explicit successful close;
- database cleanup after worker construction failure.

## Remaining work

This slice does not create the moderated synthetic asset or execute delivery processing. Separate bounded work remains for:

- composition after exact-owner moderation allow;
- exact-owner bounded delivery-lease preparation;
- exact-owner expired-delivery recovery and replay;
- immutable delivery observation;
- full mandatory asset/account cleanup and resource close;
- real authorized non-production evidence.
