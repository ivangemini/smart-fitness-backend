# Durable account deletion receipts

Status: source contract for the P9-B2 account-deletion confirmation boundary.

## Problem

A successful database deletion can commit while the final HTTP response is lost. The mobile client must not infer deletion from a transport error, an expired token, or a generic `401`, because those outcomes do not prove that the account was deleted.

The receipt contract provides a bounded opaque confirmation that survives deletion of the account, devices, sessions, synchronized records, Coach history, and Social records.

## Request identity

A receipt-enabled deletion request supplies:

- `requestId`: a client-generated UUID used only as opaque request identity;
- `statusSecret`: a high-entropy base64url secret sent in the request body;
- the authenticated account and current password.

The server stores only a SHA-256 hash of `statusSecret`. The raw secret is not stored, logged, returned, placed in a URL, or associated with provider payloads.

The existing password-only deletion request remains accepted for released-client compatibility. It does not provide uncertain-response reconciliation and should be replaced by the coordinated mobile receipt flow.

## Server ordering

For a receipt-enabled request the backend performs:

1. active-session authentication;
2. current-password verification;
3. create-or-load of the opaque receipt;
4. legal-hold and managed-media cleanup preparation;
5. one PostgreSQL transaction that transitions the receipt, deletes the user row with account cascades, and completes the receipt;
6. response serialization only after the transaction commits.

Managed-media cleanup remains before database deletion. Storage or delivery failure leaves the user row intact and records a bounded blocker on the receipt.

The PostgreSQL transaction makes the account deletion and terminal receipt state atomic. A database exception rolls back both effects. The receipt is then marked blocked with `database_deletion_incomplete`, permitting an authenticated replay with the same request identity while the account still exists.

## Public receipt states

The status API returns only:

- `pending`;
- `blocked` with one bounded blocker code;
- `completed`.

The internal `deleting_database` state is mapped to `pending` and is not exposed as evidence of completion.

Bounded blocker codes are:

- `legal_hold_active`;
- `private_media_cleanup_incomplete`;
- `delivery_cleanup_incomplete`;
- `server_cleanup_incomplete`;
- `database_deletion_incomplete`.

Raw provider errors, object keys, user IDs, emails, tokens, passwords, stack traces, SQL errors, and arbitrary properties are not returned.

## Status lookup

`POST /v1/auth/account-deletion/status` accepts the opaque `requestId` and `statusSecret` in the request body. Authentication is intentionally not required because the user, devices, and sessions no longer exist after successful deletion.

A wrong request/secret pair returns the same not-found error. Secret comparison uses a fixed-length SHA-256 digest and timing-safe equality.

The status endpoint returns only the versioned receipt status, bounded blocker, expiry, and completion timestamp. It does not expose receipt ownership before completion.

## Retention

Receipts have a source-enforced 30-day expiry from creation. Completion removes `ownerUserId` from the receipt while retaining only the opaque request UUID, secret hash, bounded state, and timestamps.

The source contract does not claim that an operational purge schedule is deployed. A later authorized worker or database policy must delete expired receipts and prove retry/failure evidence before production activation.

## Retry and concurrency

- The same request UUID and status secret are immutable.
- Reusing a request UUID with another secret or account does not reveal the existing receipt.
- Cleanup preparation must be idempotent and restart-safe.
- Database deletion and receipt completion occur in one transaction.
- A committed result is recovered through the status endpoint rather than replaying authentication after the account is gone.
- A blocked request may be retried with the same identity after its blocker is resolved.

## Mobile continuation

The coordinated mobile slice must:

1. generate the request UUID and high-entropy status secret;
2. persist them in native secure storage before the destructive request;
3. retain the current local session and account data after an uncertain transport failure;
4. query the status endpoint using the same receipt identity;
5. begin account-data and token cleanup only after authoritative `completed` status;
6. retain the existing local cleanup marker until both account data and authentication cleanup finish;
7. remove the receipt secret after terminal local cleanup.

A generic authentication failure is not deletion confirmation.

## Boundaries

This source slice does not run production migrations, deploy the backend, enable providers, mutate legal holds, delete production objects, schedule workers, publish OTA/EAS updates, build native applications, or activate production behavior.
