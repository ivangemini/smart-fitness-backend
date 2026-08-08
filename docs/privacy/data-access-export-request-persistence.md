# Data-access export request persistence

Updated: 2026-08-08

## Scope

This P9-D slice persists the bounded audit/idempotency identity defined by `src/privacy/data-access-export-audit.ts` without activating export assembly, archive generation, delivery, or the default application route.

## Durable model

`data_access_export_requests` stores only:

- internal owner UUID;
- opaque canonical request reference;
- audit and preparation schema versions;
- `json_v1` format;
- canonical selected candidate-export surface IDs;
- SHA-256 request fingerprint;
- optional SHA-256 account-scoped idempotency-key hash;
- identity-reverification timestamp;
- creation timestamp.

The table deliberately has no password, copied password hash, raw idempotency key, reusable authorization proof, projection payload, archive content, provider payload, bearer credential, download token, or delivery credential column.

## Ownership and deletion

Every repository read resolves by both `user_id` and the requested identity. The owner foreign key references `users(id)` with `ON DELETE CASCADE`, so these owner-bound audit rows are removed with account deletion.

The opaque request reference is globally unique. Keyed retry identity is unique on `(user_id, idempotency_key_hash)`. PostgreSQL permits multiple `NULL` values under that unique index, so unkeyed requests remain independent and are not implicitly deduplicated by fingerprint.

## Concurrent retry semantics

`DataAccessExportRequestRepository.createOrReplay` uses the database uniqueness boundary rather than a process-local lock:

1. owner-scoped lookup for an existing keyed identity;
2. if present, compare the canonical request fingerprint and replay or conflict;
3. otherwise attempt the insert with `ON CONFLICT DO NOTHING` against the owner/key identity;
4. if another request won the race, re-read the owner-scoped row and resolve replay versus same-key/different-fingerprint conflict.

This preserves committed-response-loss recovery across application processes and prevents duplicate keyed export requests under concurrent retries.

## Database constraints

Migration `0038_data_access_export_requests.sql` enforces:

- owner foreign key with cascade deletion;
- schema versions fixed to version 1;
- format fixed to `json_v1`;
- a non-empty bounded JSON candidate-surface array containing only the seven complete projection surface IDs;
- lowercase 64-character SHA-256 request fingerprints;
- nullable lowercase 64-character SHA-256 idempotency-key hashes;
- identity reverification no later than record creation;
- unique request references;
- account-scoped keyed uniqueness;
- owner/creation index for future bounded status/audit access.

No migration is executed against production by this work. The SQL is repository migration evidence only until a separately authorized deployment applies it.

## Evidence

`tests/data-access-export-request-postgres.test.ts` covers the intended PostgreSQL behavior, including canonical replay, fingerprint conflict, concurrent retry convergence, cross-owner isolation, independent unkeyed requests, account-deletion cascade, reviewed column allowlisting, and database-level constraint rejection.

The repository's existing migration integration suite also includes `data_access_export_requests` in the exact expected public table set. Backend PostgreSQL CI applies the full migration chain twice, so migration application and idempotency remain guarded without changing the CI workflow.

## Still fail closed

This persistence layer is not public export availability:

- default `createApp()` still does not compose the optional data-access export route;
- `/prepare` still does not create these records;
- `/prepare` still returns `DATA_EXPORT_NOT_AVAILABLE` when explicitly composed and authorized through its current checks;
- projection assembly is not invoked;
- no archive or secure delivery implementation exists;
- no mobile export UI exists.

The next safe integration slice is to wire authenticated, freshly reverified preparation into this durable audit store while preserving the standing `DATA_EXPORT_NOT_AVAILABLE` response and keeping projection assembly disabled.
