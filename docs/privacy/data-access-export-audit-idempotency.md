# Data-access export auditability and idempotency semantics

Updated: 2026-08-08

## Scope

This P9-D slice defines the source-only audit identity and idempotent replay contract that must exist before export execution can be made durable.

It does not persist audit rows, activate the optional export route, invoke projection assembly, generate archives, deliver files, query providers, run migrations, deploy backend code, or access production data.

## Request identity

`src/privacy/data-access-export-audit.ts` defines audit schema version 1.

A request identity contains only bounded metadata:

- audit schema version;
- preparation schema version;
- `json_v1` format;
- canonical selected surface IDs;
- SHA-256 request fingerprint;
- optional SHA-256 account-scoped idempotency-key hash.

The fingerprint is computed from the versioned request contract after surface IDs are reordered into the canonical export registry order. Equivalent selections therefore fingerprint identically even if callers submit them in a different order.

The fingerprint does not contain the password, user ID, reusable authorization proof, projection payload, provider payload, archive contents, or internal repository errors.

## Idempotency-key handling

Explicit idempotency keys are optional at this source-contract layer.

When a caller supplies one, it must be printable non-whitespace ASCII after trimming and contain between 8 and 128 characters. Invalid explicit keys fail closed; they are never silently treated as an unkeyed request.

The raw key is never included in audit metadata. The stored identity is intended to be the SHA-256 hash of the normalized key in an account-scoped namespace. Reusing the same raw key in two different accounts therefore produces different stored hashes.

Requests without an explicit key are not automatically deduplicated. This avoids turning an identical export selection into an indefinite implicit idempotency key.

## Replay and committed-response-loss semantics

For an explicit idempotency key, durable persistence must resolve the account-scoped key before creating a second export request.

The contract is:

1. no existing keyed record: create one new canonical request;
2. existing record with the same owner, key hash, and request fingerprint: replay the existing request reference;
3. existing record with the same owner/key hash but a different request fingerprint: return an idempotency conflict;
4. an existing record whose owner or key identity does not match the current account-scoped lookup: fail closed as an audit identity mismatch.

The replay case is the committed-response-loss recovery path: if a server committed the canonical request but the client did not receive the response, retrying the same key and payload must recover the original request reference rather than enqueue another export.

Replay semantics do not authorize archive generation or delivery. They only identify the canonical request.

## Audit metadata boundary

`createDataAccessExportAuditMetadata` builds a bounded persistence candidate containing:

- the normalized internal owner ID;
- an opaque request reference;
- the request identity fields above;
- creation and identity-reverification timestamps;
- an explicit `reusableAuthorizationStored: false` invariant.

Identity re-verification must not be timestamped after record creation.

The function has no password or reusable-proof field. Serializing its result therefore cannot accidentally retain those values through this contract. Raw idempotency keys are also absent.

The owner ID is intentionally internal persistence metadata. A later public status/download DTO must define its own response projection and must not expose internal ownership columns merely because they exist in the audit row.

## Persistence requirements for the next slice

A durable store implementing this contract must:

- scope every lookup and mutation by `user_id`;
- enforce one keyed identity per account-scoped idempotency-key hash;
- preserve the canonical request reference for replay;
- detect same-key/different-fingerprint conflicts transactionally;
- never store plaintext passwords, password hashes copied from `users`, raw idempotency keys, reusable authorization proofs, projection payloads, archive contents, provider payloads, or bearer/download credentials;
- delete owner-bound export audit rows with account deletion unless a separately reviewed legal/operational requirement explicitly changes that policy;
- keep retention/expiry semantics explicit before public delivery is enabled.

## Evidence

`tests/data-access-export-audit.test.ts` covers:

- canonical request fingerprints independent of caller surface ordering;
- account-scoped key hashing;
- rejection of malformed explicit keys;
- successful committed-response-loss replay;
- deterministic same-key/different-request conflict;
- cross-owner mismatch fail-closed behavior;
- no implicit dedupe for unkeyed requests;
- bounded audit metadata and reusable-authorization exclusion;
- invalid owner/reference/timestamp rejection.

## Explicit non-goals

This slice does not implement or authorize:

- database schema or migration changes;
- audit persistence;
- route/default-app composition changes;
- projection-loader execution;
- archive generation or object storage;
- download authorization or delivery tokens;
- mobile export UI;
- provider activation;
- deployment or production execution.
