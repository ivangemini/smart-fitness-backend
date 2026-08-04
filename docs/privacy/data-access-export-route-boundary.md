# Guarded data access export route boundary

Status: P9-D source-only route composition. Disabled by default.

The executable boundary is:

- `src/routes/privacy/data-access-export-routes.ts`;
- the optional `dataAccessExportRoutes` dependency in `src/app/createApp.ts`;
- `tests/data-access-export-route.test.ts`.

This slice does not make data export available. It proves how authentication, request validation, rate-limit dependency and current-password re-verification must compose before any export assembly can begin.

## Default state

The route is not registered by the default `createApp()` composition.

No environment variable, production configuration or provider runtime enables it. A caller must explicitly inject `dataAccessExportRoutes` with a `consumeAttempt` dependency.

The default production composition therefore returns `404` for:

`POST /v1/privacy/data-access/export/prepare`

This fail-closed default is required while durable per-account request controls and export assembly remain incomplete.

## Explicit composition dependency

The optional route requires an injected attempt guard:

- input: authenticated `userId` and `sessionId`;
- output: `allowed` or `rate_limited`;
- failure: the route returns `503 DATA_EXPORT_RATE_LIMIT_UNAVAILABLE`.

There is no permissive fallback.

The source does not provide an in-memory production limiter. A future activation must supply a durable, bounded, multi-instance-safe implementation with reviewed limits and expiry.

## Processing order

The route processes a request in this order:

1. Require a valid authenticated session.
2. Strictly validate the versioned request body.
3. Reject duplicate or unknown surfaces.
4. Consume the injected per-account/session attempt guard.
5. Re-verify the current password against the authenticated user.
6. Invoke the fail-closed export preparation service.
7. Return only a bounded blocked response.

Authentication and structural validation happen before the attempt guard. The attempt guard runs before password verification so a rate-limited caller does not receive another credential-check opportunity.

## Request boundary

The body contains exactly:

- `schemaVersion: 1`;
- `format: json_v1`;
- one or more unique registered `surfaceIds`;
- `password` between 8 and 200 characters.

Unknown keys, versions, formats, surfaces, duplicates and empty arrays fail with request validation before the rate-limit dependency is called.

The authenticated user identity is derived from `request.auth`; it is never accepted from the body.

## Current-password re-verification

After the attempt guard allows the request, the route loads only the authenticated user and verifies the supplied current password with the existing password verifier.

Incorrect credentials return the existing bounded error code:

- `401 AUTH_INVALID_CREDENTIALS`.

Database/password-verifier failure is mapped by the preparation boundary to:

- `503 DATA_EXPORT_IDENTITY_REVERIFICATION_UNAVAILABLE`.

The password is not returned, logged, persisted or converted into a reusable authorization receipt.

## Public response

A successfully authenticated, rate-allowed and password-reverified request still returns:

- HTTP `409`;
- `status: blocked`;
- `code: DATA_EXPORT_NOT_AVAILABLE`;
- `retryable: false`;
- `reusableAuthorization: false`;
- the validated format and selected surface IDs.

The public response does not expose:

- table names;
- database columns;
- excluded secret-class names;
- internal preparation issue codes;
- user, session or device identifiers;
- password or password hashes;
- provider/object-storage details;
- moderation, legal-hold or audit internals.

No successful response or downloadable payload exists.

## What remains blocked

This route boundary does not implement:

- a production durable attempt limiter;
- export request persistence;
- ownership-safe database repositories;
- field allowlist adapters;
- snapshot, ordering, pagination or maximum-size rules;
- audit records;
- idempotency or committed-response-loss replay;
- mobile-local data transformation;
- archive generation;
- synchronous export payloads;
- email or object-storage delivery;
- expiry, revocation or artifact cleanup;
- user-facing mobile integration;
- public privacy wording.

The route must remain absent from production composition until the required dependencies and reviews are complete.

## Evidence

The PostgreSQL route tests prove:

- the default composition has no endpoint;
- unauthenticated requests cannot consume an attempt;
- malformed/duplicate requests fail before attempt consumption;
- missing rate-limit infrastructure fails closed;
- rate limiting occurs before password verification;
- incorrect passwords use the bounded auth error;
- valid re-verification still returns only the safe blocked response;
- response bodies contain no user email, password, table names, secret-class labels or internal blocker codes.

These tests use disposable CI PostgreSQL data. They are not production execution evidence.

## Activation prerequisites

Before the route can be composed in a deployed environment:

1. Approve the exact data-access/export scope and regional behavior.
2. Implement a durable per-account multi-instance attempt limiter.
3. Implement ownership-safe repositories and explicit field allowlists.
4. Define deterministic snapshot and maximum export size semantics.
5. Add privacy-safe audit and idempotency records.
6. Define retry and committed-response-loss behavior.
7. Implement the mobile companion export and reviewed UI.
8. Select synchronous delivery or prove an expiring/revocable provider lifecycle.
9. Complete security, privacy, localization and accessibility review.
10. Run authorized deployed-backend and real-device evidence.

## Authorization boundaries

This source slice does not authorize:

- enabling the route in production or staging;
- deployment or migration outside CI;
- querying or exporting production user data;
- provider selection, credentials, email or object delivery;
- worker scheduling;
- archive generation;
- legal-hold or moderation-record changes;
- native build or OTA/EAS publication;
- public privacy-policy publication.
