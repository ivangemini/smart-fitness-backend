# Backend-owned sync conflict resolution

## Scope of the first P7 slice

This slice adds a service/repository contract for explicit user choice on a strict subset of sync conflicts. It does not add an HTTP route or mobile action yet.

The only user-resolvable conflicts in this slice are revision-mismatch conflicts where exactly one side is a tombstone:

- local delete versus authoritative remote upsert;
- local upsert versus authoritative remote delete.

Upsert-versus-upsert conflicts remain outside the explicit-choice contract because the current backend conflict row does not persist the common base payload required to explain or safely choose overlapping field edits. Tombstone-versus-tombstone records are not conflicts and are rejected. Existing automatic resolver behavior is unchanged.

## Request contract

A resolution request is strict and versioned. It requires:

- authenticated user ownership;
- a device owned by that authenticated user;
- conflict UUID;
- expected conflict revision;
- expected authoritative remote revision;
- one bounded choice: `keep_local` or `keep_remote`;
- one bounded idempotency key.

The client cannot submit a user ID, owner ID, account ID, entity type, entity ID, payload, resolved value, or target revision. Those values are loaded from the owned conflict and authoritative sync history.

## Authoritative checks

Inside one user-revision transaction, the service:

1. acquires the existing per-user advisory revision lock;
2. rechecks restart-safe idempotency;
3. loads the conflict by authenticated owner and conflict ID;
4. requires `pending`, the exact expected conflict revision, and a supported delete-versus-upsert shape;
5. requires the stored remote revision to equal the request;
6. loads the latest applied operation for the entity and requires its revision, operation type, and payload to match the conflict's remote snapshot;
7. rejects selected payloads containing ownership fields;
8. validates the derived operation through the existing sync entity dispatcher.

Any changed authoritative revision, resolved conflict, malformed payload, unsupported conflict, ownership mismatch, or reused idempotency key fails closed.

## Atomic resolution

The service reserves the next global user revision and publishes the chosen version as a normal applied sync operation for the original entity:

- `keep_local` applies the local payload or tombstone through the existing routed domain operation, then records it;
- `keep_remote` does not reapply already-authoritative domain state, but records the remote payload or tombstone at the new revision so every pull client receives the choice deterministically.

At the same revision, a compare-and-set updates the conflict from `pending` to `resolved`. The transaction rolls back if domain application, operation creation, or conflict resolution fails.

## Restart-safe replay and concurrency

The conflict row stores private resolution audit metadata:

- resolution idempotency key;
- SHA-256 request hash over the fixed request fields;
- resolving device ID.

The public conflict DTO remains unchanged.

A replay succeeds only when the conflict audit metadata and the applied entity operation exactly match the original request and resolved state. Reusing the key for any other conflict, device, expected revision, remote revision, choice, entity operation, or payload returns a conflict error.

The user revision lock plus pending-conflict compare-and-set makes concurrent different choices deterministic: one transaction commits and every later choice observes an already-resolved conflict.

## Persistence migration

Migration `0034_sync_conflict_resolution.sql` adds only private resolution audit columns, a device foreign key, hash/pair checks, and a per-user resolution-idempotency unique index. It does not rewrite existing conflict rows or alter existing sync operation/entity schemas.

## Deferred slices

Separate bounded work remains for:

1. an authenticated API route and strict response schema;
2. pull/API integration coverage for the route;
3. strict mobile parsing and explicit choice UI;
4. safe upsert-versus-upsert choice only after a backend base-payload contract exists;
5. roadmap synchronization after each merged contract.

No deployment, migration execution outside CI, production data action, client UI, OTA/EAS publication, native build, or production activation is part of this slice.
