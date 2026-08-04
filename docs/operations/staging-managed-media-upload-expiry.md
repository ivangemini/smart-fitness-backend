# Staging Managed-Media Exact-Owner Upload Expiry

## Scope

This source-only P6 boundary expires one known stale `upload_pending` asset owned by the synthetic staging account. It does not call the global stale-upload selector or choose unrelated rows.

## Required sequence

1. Validate the synthetic owner and exact asset identifiers.
2. Read only that owner/asset pair.
3. Require `upload_pending`, a private quarantine object key, and a real deadline at or before the injected current time.
4. Delete the exact private quarantine object first.
5. Apply the existing `failed/upload_expired` state-version compare-and-set.
6. Accept only an exact already-expired replay after a concurrent compare-and-set winner.
7. Emit fixed aggregate evidence without identifiers, object keys, timestamps, provider payloads, rows, or raw errors.

## Failure behavior

- A future deadline is rejected; expiry is never fabricated by backdating.
- Private deletion failure stops before the database transition so the existing worker may retry safely.
- A non-pending, non-expired, missing, cross-owner, or stale result fails closed.
- An already `failed/upload_expired` exact-owner row replays without another object deletion or state transition.

## Authorization boundary

No real staging/provider request, deployment, migration outside CI, worker scheduling, capability mutation, native build, OTA/EAS publication, or production action is performed by this slice.
