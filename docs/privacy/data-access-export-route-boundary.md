# Guarded data access export route boundary

Status: P9-D source-only route composition. Disabled by default.

The executable boundary is:

- `src/routes/privacy/data-access-export-routes.ts`;
- the optional `dataAccessExportRoutes` dependency in `src/app/createApp.ts`;
- `tests/data-access-export-route.test.ts`.

A separate durable PostgreSQL implementation of the required attempt guard now exists in:

- `src/privacy/data-access-export-attempt-limiter.ts`;
- `src/repositories/data-access-export-attempt-limit-repository.ts`;
- `src/schema/data-access-export-attempt-limits.ts`;
- migration `0037_data_access_export_attempt_limits.sql`.

This source does not make data export available. It proves how authentication, request validation, durable rate-limit dependency and current-password re-verification must compose before any export assembly can begin.

## Default state

The route is not registered by the default `createApp()` composition.

No environment variable, production configuration or provider runtime enables it. A caller must explicitly inject `dataAccessExportRoutes` with a `consumeAttempt` dependency.

The default production composition therefore returns `404` for:

`POST /v1/privacy/data-access/export/prepare`

This fail-closed default remains required while export assembly, audit/idempotency, delivery, product integration and policy review are incomplete.

## Explicit composition dependency

The optional route requires an injected attempt guard:

- input: authenticated `userId` and `sessionId`;
- output: `allowed` or `rate_limited`;
- failure: the route returns `503 DATA_EXPORT_RATE_LIMIT_UNAVAILABLE`.

There is no permissive fallback.

The source intentionally does not provide an in-memory production limiter. The separate PostgreSQL implementation is bounded, account-scoped and multi-instance-safe, but default `createApp()` does not inject it. Deployed route composition still requires separate approval and operational validation.

## Processing order

The route processes a request in this order:

1. Require a valid authenticated session.
2. Strictly validate the versioned request body.
3. Reject duplicate or unknown surfaces.
4. Consume the injected account-scoped attempt guard.
5. Re-verify the current password against the authenticated user.
6. Invoke the fail-closed export preparation service.
7. Return only a bounded blocked response.

Authentication and structural validation happen before the attempt guard. The attempt guard runs before password verification so a rate-limited caller does not receive another credential-check opportunity.

The durable source implementation accepts the session ID required by this route contract but keys state by account and policy. Switching sessions cannot reset the same account's attempt budget.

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

## Durable limiter state

The source limiter uses one compact PostgreSQL row per account and policy:

- policy key `data_access_export_prepare_15m`;
- fixed window of 15 minutes;
- five allowed attempts;
- persisted count capped at six, representing the first denied state;
- atomic conflict update shared across independent backend instances;
- in-place reset when the fixed window changes;
- cascade deletion with the owning account.

The limiter stores no password, session token, request body, selected surface IDs or export contents. Storage failure propagates to the route's existing fail-closed `503` response.

These source properties do not prove a deployed migration, monitoring, stale-row cleanup or approved route activation.

## What remains blocked

This route boundary still does not implement or activate:

- default or deployed route composition using the durable limiter;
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

The PostgreSQL route and limiter tests prove:

- the default composition has no endpoint;
- unauthenticated requests cannot consume an attempt;
- malformed/duplicate requests fail before attempt consumption;
- missing rate-limit infrastructure fails closed;
- rate limiting occurs before password verification;
- exactly five concurrent attempts are allowed across two independent app/database instances;
- additional traffic is rate-limited without unbounded count growth;
- the compact row resets in the next fixed window;
- incorrect passwords use the bounded auth error;
- valid re-verification still returns only the safe blocked response;
- response bodies contain no user email, password, table names, secret-class labels or internal blocker codes.

These tests use disposable CI PostgreSQL data. They are not production execution evidence.

## Activation prerequisites

Before the route can be composed in a deployed environment:

1. Approve the exact data-access/export scope and regional behavior.
2. Approve and explicitly inject the durable limiter into the selected environment composition.
3. Apply and validate the migration only through an authorized deployment procedure.
4. Define operational monitoring and stale-row cleanup expectations.
5. Implement ownership-safe repositories and explicit field allowlists.
6. Define deterministic snapshot and maximum export size semantics.
7. Add privacy-safe audit and idempotency records.
8. Define retry and committed-response-loss behavior.
9. Implement the mobile companion export and reviewed UI.
10. Select synchronous delivery or prove an expiring/revocable provider lifecycle.
11. Complete security, privacy, localization and accessibility review.
12. Run authorized deployed-backend and real-device evidence.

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
