# Resend Password Reset Delivery

## Status

This document defines the selected Provider and Release Readiness P5
password-reset delivery contract and runtime boundary.

Selected provider and operation:

- provider: Resend;
- operation: Send Email;
- endpoint: `POST https://api.resend.com/emails`;
- authentication: Bearer API key;
- content type: `application/json`;
- direct-HTTP user agent: `smart-fitness-backend/password-reset`;
- duplicate suppression: deterministic `Idempotency-Key`;
- success: HTTP `200` plus a strict bounded object containing only `id`.

Official contract references:

- `https://resend.com/docs/api-reference/introduction`;
- `https://resend.com/docs/api-reference/emails/send-email`;
- `https://resend.com/docs/api-reference/errors`;
- `https://resend.com/docs/dashboard/emails/idempotency-keys`;
- `https://resend.com/docs/api-reference/rate-limit`.

The source boundary now contains deterministic request construction, trusted
reset-link construction, bilingual plain-text/HTML templates, strict success
parsing, one shared bounded HTTP call per runtime attempt, bounded adapter-owned
retry, official status/error-name classification, and mapping into the existing
`PasswordResetDelivery` contract.

It does not add a Resend account, API key, verified sender/domain, DNS records,
real network call, provider factory, environment selector change, production
source-support validation, readiness, capability enablement, deployment, or
production email activation.

## Selection rationale

Resend exposes a small explicit REST contract: one HTTPS base, one send-email
operation, Bearer authentication, direct plain-text and HTML bodies, a bounded
idempotency header, standard HTTP classes, and documented error identifiers.

The backend already has a provider-neutral HTTPS transport with bounded timeout,
request/response sizes, cancellation, rate-limit metadata, retryable/terminal
status classification, redirect blocking, and redacted transport failures. The
runtime therefore adds no provider SDK or second transport abstraction.

Selection and source completion are not commercial or operational commitments.
Verified sender/domain setup, account review, quotas, costs, credentials, real
delivery, and production activation remain external.

## Request and template boundary

The request builder accepts the existing provider-neutral delivery request plus:

- Resend API key;
- sender email address;
- trusted application reset-route base URL.

It validates bounded recipient/sender addresses, a bounded non-reflective API
key, URL-safe opaque token, valid expiry, and an exact HTTPS route with no URL
credentials, existing query, fragment, or origin-only `/` path.

The builder adds exactly one URL-encoded `token` query parameter and emits only:

- `from`;
- one-item `to`;
- `subject`;
- `html`;
- `text`.

Callers cannot override the endpoint, method, authorization scheme, user agent,
idempotency identity, extra recipients, attachments, tags, scheduling, provider
templates, custom headers, or arbitrary JSON. Request bytes are capped at 32
KiB and response bytes at 16 KiB.

One message contains bounded English and Russian subject, plain-text, and HTML
content because the current account/token model has no trusted locale. The copy
contains the reset link, exact ISO-8601 UTC expiry, and guidance to ignore an
unrequested reset. It contains no account email in message copy, identity,
device/IP/location metadata, analytics pixel, remote image, attachment, or
tracking link. Dynamic URL and expiry values are HTML-escaped.

## Authentication and secret boundary

The API key appears only in the outbound authorization header:

```text
Authorization: Bearer <api-key>
```

It is excluded from the JSON body, link, templates, idempotency key, errors,
provider-neutral request, parser output, and tests. API keys are not committed;
later composition may read them only from the backend environment or deployment
secret store.

Runtime and contract errors expose only constant messages and bounded internal
codes. They never reflect email, token, reset URL, API key, sender, request body,
provider message, response body, endpoint, or idempotency key.

## Idempotency boundary

The idempotency key is a SHA-256-derived identity for one normalized recipient
and opaque token. It changes when either changes and contains neither value.

The runtime builds one request before the attempt loop, so every attempt reuses
exactly the same URL, body, and idempotency key. Resend documents a 24-hour
idempotency window and returns the original success for a safely repeated
request. `concurrent_idempotent_requests` permits a later retry;
`invalid_idempotent_request` is terminal because the same key was paired with a
different payload.

Provider idempotency does not replace domain ownership. The existing
password-reset service still owns token creation, cooldown, undelivered-token
invalidation, reset consumption, replay rejection, password replacement, and
all-session revocation.

## Runtime and retry ownership

`createResendPasswordResetDelivery` returns the existing
`PasswordResetDelivery` interface and marks it enabled only as an instantiated
source adapter. This does not imply application-root composition, readiness, or
product capability enablement.

Runtime configuration is bounded to:

- timeout `100..30000` ms;
- attempts `1..3`;
- injected provider HTTP transport;
- optional injected sleep function for deterministic tests.

Each adapter attempt performs exactly one shared transport call. There is no
nested transport retry. Default retry delays after attempts one and two are 250
ms and 1000 ms. A validated `Retry-After` value takes precedence and is capped at
30 seconds.

The password-reset service invokes delivery once. The adapter owns only its
bounded provider attempts. After final adapter failure, it throws one constant
error; the existing service then consumes the undelivered token exactly as
before.

The current delivery interface has no caller `AbortSignal`. The adapter does not
claim caller-cancellation propagation. Shared transport timeout remains active;
a transport `cancelled` result is terminal rather than silently retried.

## Success boundary

Success requires all of:

- HTTP status `200`;
- shared classification `success`;
- media type `application/json` with optional parameters;
- strict response body `{ "id": "<bounded-id>" }`.

The parser rejects empty, malformed, oversized, unknown-field, missing-ID, and
unsupported-ID responses. The provider message ID is validated and then
discarded; it is not persisted, logged, returned to mobile, exposed through
capabilities, or included in user-visible state.

## Provider error classification

The runtime reads only a bounded documented `name` identifier and an optional
numeric `statusCode` that must match the HTTP status. It does not read, retain,
or expose the provider `message`. Unknown identifiers, malformed JSON, and
status mismatches fail closed.

Retryable outcomes:

- shared transport timeout, network failure, or open circuit;
- HTTP `408`, `425`, `502`, `503`, or `504` through the shared retryable status
  classification;
- any `5xx` response;
- HTTP `429` only with `rate_limit_exceeded`;
- HTTP `409` only with `concurrent_idempotent_requests`.

Terminal outcomes include:

- `invalid_idempotency_key` and `validation_error`;
- `missing_api_key`, `restricted_api_key`, and `invalid_api_key`;
- `not_found` and `method_not_allowed`;
- `invalid_idempotent_request`;
- request/field/from/access/parameter/region failures;
- daily or monthly quota exhaustion;
- `security_error`;
- transport cancellation, invalid request/response, response overflow, malformed
  success, wrong content type, contract drift, and unknown failures.

Quota exhaustion is deliberately terminal for this bounded request because
immediate attempts cannot repair account quota. Provider messages are never used
to distinguish sender-domain or testing-recipient failures; those remain
configuration/readiness concerns for the later factory slice.

## Conformance boundary

Deterministic tests cover:

- fixed endpoint, method, timeout, response budget, and headers;
- one-call success and exact JSON/media-type validation;
- stable URL/body/idempotency identity across attempts;
- bounded default and `Retry-After` delays;
- rate-limit and concurrent-idempotency retry followed by success/failure;
- timeout, network, and server retry exhaustion;
- terminal authentication, validation, sender, quota, idempotency, and security
  outcomes;
- malformed success, wrong media type, cancellation, unknown error identifier,
  and status-code mismatch;
- invalid timeout/attempt configuration;
- email, token, link, API key, sender, provider message/payload, body, endpoint,
  and idempotency-key non-disclosure.

Tests inject transport and sleep. They make no network calls and require no
provider account, credentials, sender domain, or DNS configuration.

## Remaining P5 source work

Before Resend can become source-ready in the application:

1. add strict backend environment support for the documented `resend` selector;
2. compose the complete adapter only in the backend application root with the
   existing fetch transport;
3. update production source-support validation and password-reset runtime
   readiness only after configuration/factory conformance is green;
4. keep configured, ready, enabled, and operational states separate;
5. preserve unavailable defaults when settings are absent and fail production
   startup closed when an enabled capability is incomplete;
6. add deterministic configuration, composition, readiness, capability, and
   secret-redaction tests without real delivery;
7. complete mobile app/universal-link source configuration and release-grade
   token/navigation/accessibility coverage;
8. keep sender-domain/DNS setup, provider credentials, account/quota evidence,
   real email delivery, deployment, physical-device link validation, and
   production activation external.

No production or staging activation is authorized by this document.
