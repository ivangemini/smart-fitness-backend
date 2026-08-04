# Staging Managed-Media Exact-Owner Cleanup Evidence

## Scope

This P6 source boundary verifies cleanup for one known synthetic-owned managed-media asset that is already in the `deleted` state.

It does not claim or list global cleanup operations and does not select unrelated staging rows.

## Required sequence

1. Validate the synthetic owner and asset identifiers.
2. Read only that exact owner/asset pair.
3. Require the asset to be deleted before cleanup.
4. Invoke the existing owner-scoped `cleanupDeletedAsset` boundary.
5. Require private-origin cleanup when normalized private media exists.
6. Require immutable-delivery cleanup when delivery previously started.
7. Replay the same exact owner cleanup and require stable state version and cleanup timestamps.
8. Emit aggregate evidence only.

## Evidence exclusions

Evidence contains no owner or asset identifiers, object keys, immutable prefixes, URLs, hashes, provider payloads, raw rows, claim tokens, lease timestamps, or raw exceptions.

## Safety boundary

This source slice performs no real staging or provider request in CI. It does not add a global cleanup selector, change cleanup ordering, alter legal-hold behavior, change retention, add routes or DTO fields, mutate persistence schemas, schedule workers, enable capabilities, deploy services, publish OTA/EAS updates, or perform production actions.
