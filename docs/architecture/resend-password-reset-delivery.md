# Resend Password Reset Delivery

## Status

The Provider and Release Readiness P5 backend delivery source boundary is
complete.

Selected provider and operation:

- provider selector: `resend`;
- operation: Send Email;
- endpoint: `POST https://api.resend.com/emails`;
- authentication: Bearer API key;
- content type: `application/json`;
- direct-HTTP user agent: `smart-fitness-backend/password-reset`;
- duplicate suppression: deterministic `Idempotency-Key`;
- success: HTTP `200` plus a strict bounded object containing only `id`.

The source now includes request and template construction, strict success and
failure parsing, bounded runtime retries, environment validation, application-root
composition, privacy-safe readiness, capability gating, and deterministic
no-network conformance.

This does not configure a Resend account, API key, verified sender/domain, DNS,
real delivery, deployment, app-link association, product enablement, or
production activation.

## Provider and configuration boundary

The only production selector accepted for this adapter is `resend`. The obsolete
generic `external_http` selector is rejected.

Configuration inputs are limited to:

- `PASSWORD_RESET_DELIVERY_PROVIDER=resend`;
- `PASSWORD_RESET_DELIVERY_API_KEY`;
- `PASSWORD_RESET_FROM_ADDRESS`;
- `PASSWORD_RESET_APP_LINK_BASE_URL`;
- `PASSWORD_RESET_DELIVERY_TIMEOUT_MS` in `100..30000`;
- `PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS` in `1..3`;
- `PASSWORD_RESET_DELIVERY_ENABLED`, which remains a separate product flag.

The Resend endpoint is fixed in source and is not configurable through the
environment. This prevents endpoint substitution and keeps provider selection
explicit.

The API key is bounded to 8..512 non-whitespace characters. The sender is one
plain bounded email address. The application link must be an exact HTTPS reset
route with no credentials, existing query, fragment, or origin-only `/` path.

When the product flag is enabled in production, startup fails closed for an
unavailable or memory provider, missing settings, an invalid API key, invalid
sender, unsafe reset route, or out-of-range timeout/attempt settings. Missing
configuration preserves disabled behavior when the product flag is false.

## Composition and readiness

The concrete adapter is created only in the backend application provider root.
Routes and the password-reset service continue to depend only on the existing
provider-neutral `PasswordResetDelivery` interface.

Composition uses `FetchProviderHttpTransport`, the shared bounded provider HTTP
transport. Tests may inject a deterministic transport through the provider
runtime override. No provider SDK or second HTTP abstraction is introduced.

Capability state remains split:

- `sourceSupported`: the adapter and source contracts exist;
- `configured`: the `resend` selector and complete validated settings exist;
- `ready`: the concrete adapter was composed;
- `enabled`: the explicit password-reset product flag is true.

Complete credentials alone therefore produce a configured and ready but disabled
capability. Mobile exposure remains blocked until all four states permit the
operation.

## Request and template boundary

The request builder accepts the provider-neutral delivery request plus the
validated API key, sender, and reset-route base.

It validates bounded recipient/sender addresses, a URL-safe opaque token, valid
expiry, and the trusted reset route. It adds exactly one URL-encoded `token`
query parameter and emits only:

- `from`;
- one-item `to`;
- `subject`;
- `html`;
- `text`.

Callers cannot override the endpoint, method, authorization scheme, user agent,
idempotency identity, recipients, attachments, tags, scheduling, provider
templates, custom headers, or arbitrary JSON. Request bytes are capped at 32
KiB and response bytes at 16 KiB.

One message contains bounded English and Russian subject, plain-text, and HTML
content because the current account/token model has no trusted locale. It
contains the reset link, exact ISO-8601 UTC expiry, and guidance to ignore an
unrequested reset. It contains no account email in message copy, identity,
device/IP/location metadata, analytics pixel, remote image, attachment, or
tracking link.

## Secret and privacy boundary

The API key appears only in the outbound authorization header:

```text
Authorization: Bearer <api-key>
```

It is excluded from the body, link, templates, idempotency key, errors,
provider-neutral request, parser output, capability response, readiness summary,
and tests.

Errors and configuration summaries never reflect email, token, reset URL, API
key, sender, provider payload/message/ID, endpoint, request body, or full
idempotency key. The validated provider message ID is discarded after success.

## Idempotency and retry ownership

The idempotency key is SHA-256-derived from one normalized recipient and opaque
token. It contains neither value and remains identical across every adapter
attempt for that delivery.

Each adapter attempt performs exactly one shared transport call. There is no
nested transport retry. The adapter permits 1..3 attempts, with default delays of
250 ms and 1000 ms. A validated `Retry-After` value takes precedence and is
capped at 30 seconds.

Retryable outcomes are limited to:

- shared transport timeout, network failure, or open circuit;
- HTTP `408`, `425`, `502`, `503`, or `504`;
- any `5xx` response;
- HTTP `429` with `rate_limit_exceeded`;
- HTTP `409` with `concurrent_idempotent_requests`.

Authentication, validation, sender, quota, invalid-idempotency, security,
malformed-success, cancellation, contract-drift, and unknown failures are
terminal.

The password-reset service still owns token creation, cooldown, expiry,
undelivered-token invalidation, reset consumption, replay rejection, password
replacement, and all-session revocation. Final delivery failure therefore
continues to consume the undelivered token through the existing service
boundary.

## Success and provider-error boundary

Success requires:

- HTTP status `200`;
- shared classification `success`;
- media type `application/json` with optional parameters;
- strict response body `{ "id": "<bounded-id>" }`.

The runtime reads only a bounded documented provider error `name` and an optional
numeric `statusCode` that must match the HTTP status. Provider messages and
unknown fields are ignored. Malformed or unknown outcomes fail closed.

## Deterministic validation

No-network tests cover:

- strict environment selector and configuration validation;
- rejection of the obsolete generic selector;
- fixed endpoint and application-root composition;
- configured, ready, enabled, and capability-state separation;
- unavailable and incomplete safe defaults;
- one-call success and exact JSON/media-type validation;
- stable request body and idempotency identity across retries;
- bounded delays and Retry-After handling;
- retryable and terminal provider outcomes;
- undelivered-token invalidation preservation;
- secret, email, token, link, sender, payload, endpoint, and identifier
  non-disclosure.

Tests inject transport and sleep and require no provider account, credentials,
verified sender, DNS, or network access.

## Remaining P5 work

Backend delivery is source-ready but not operationally ready. Remaining work is:

1. synchronize the canonical cross-repository roadmap with the exact merged
   backend evidence;
2. complete mobile production app-link or universal-link source configuration;
3. add release-grade deep-link token/navigation/accessibility coverage;
4. prepare deployment configuration, sender-domain/DNS, link association, and
   smoke/runbook material in the later approved source phases;
5. perform real non-production delivery and physical-device validation only with
   explicit authorization.

No credential, provider account, real email, DNS change, deployment, environment
activation, OTA, native build, or production capability enablement is authorized
by this document.
