# Resend Password Reset Delivery Contract

## Status

This document selects and defines the first provider-specific Provider and
Release Readiness P5 password-reset delivery contract.

Selected provider and operation:

- provider: Resend;
- operation: Send Email;
- endpoint: `POST https://api.resend.com/emails`;
- authentication: Bearer API key;
- content type: `application/json`;
- required direct-HTTP header: bounded `User-Agent`;
- duplicate suppression: deterministic `Idempotency-Key`;
- success response: strict bounded object containing only `id`.

Official contract references:

- `https://resend.com/docs/api-reference/introduction`;
- `https://resend.com/docs/api-reference/emails/send-email`;
- `https://resend.com/docs/api-reference/errors`.

This source slice contains only deterministic request construction, trusted reset
link construction, bilingual plain-text/HTML templates, strict success parsing,
and deterministic no-network conformance.

It does not add a Resend account, API key, verified sender/domain, DNS records,
network call, delivery retries, provider factory, environment selector change,
production source-support validation, readiness, capability enablement,
deployment, or production email activation.

## Selection rationale

Resend was selected because its public REST contract is small and explicit:

- one fixed HTTPS base URL;
- one `POST /emails` operation;
- Bearer authentication;
- direct plain-text and HTML bodies in the request;
- one required sender, one or more recipients, and a subject;
- a bounded idempotency header;
- standard HTTP response classes and provider error identifiers.

The existing backend already has a bounded provider-neutral HTTPS transport that
supports `POST`, strict timeouts, response-size limits, cancellation, rate-limit
metadata, retryable/terminal status classes, redirect blocking, and redacted
transport errors. A later runtime slice can therefore integrate Resend without a
provider SDK or a second transport abstraction.

Selection is a source-contract decision, not a commercial or operational
commitment. Verified sender/domain setup, account review, quotas, costs,
credentials, real delivery, and production activation remain external.

## Request contract

The builder accepts the existing provider-neutral
`PasswordResetDeliveryRequest` plus source-local runtime inputs:

- recipient email;
- opaque reset token;
- token expiry date;
- Resend API key;
- sender email address;
- trusted application-link base URL.

Bounds and invariants:

- recipient and sender are normalized valid email addresses up to 320 characters;
- sender uses a plain address only in this source version; display names are not
  accepted;
- API keys are bounded, non-empty, and cannot contain whitespace or line breaks;
- reset tokens are bounded URL-safe opaque values and cannot contain query,
  fragment, whitespace, or line-break injection;
- the application-link base must be an exact HTTPS route with no credentials,
  query, or fragment;
- the base path cannot be `/` because the configured value must identify the
  reset route, not merely an origin;
- the builder adds the token through `URLSearchParams` as the single `token`
  query parameter;
- callers cannot override the Resend endpoint, HTTP method, content type,
  authorization scheme, user agent, idempotency key, extra recipients, custom
  headers, attachments, tags, schedules, provider templates, or arbitrary JSON;
- the request body is capped at 32 KiB;
- the response budget is capped at 16 KiB.

The request body contains exactly:

- `from`;
- `to`, with one recipient;
- `subject`;
- `html`;
- `text`.

No CC, BCC, reply-to, attachments, custom headers, tags, scheduling, provider
stored template, or React payload is emitted.

## Authentication and secret boundary

The API key is used only in:

```text
Authorization: Bearer <api-key>
```

It is not included in the JSON body, reset link, templates, idempotency key,
errors, provider-neutral delivery request, or parser output.

Contract errors use a constant non-reflective message and a bounded internal
code. The source tests verify that unsafe API-key input is not reflected through
stringification or JSON serialization of errors.

The API key is not committed. A later configuration/runtime slice may accept it
only from the backend environment or deployment secret store.

## Trusted reset-link boundary

The configured base URL must be the exact HTTPS password-reset application route,
for example:

```text
https://app.example.invalid/auth/reset-password
```

The builder appends only:

```text
?token=<url-encoded-opaque-token>
```

The builder rejects:

- HTTP or custom schemes;
- URL credentials;
- pre-existing query or fragment;
- origin-only `/` paths;
- malformed URLs.

This source contract does not configure an app-link domain, universal-link
association file, DNS, native entitlement, Android intent filter, or production
route. Those remain later source and external validation boundaries.

## Template boundary

One delivery contains both English and Russian content because the current
password-reset token record and user account do not store a trusted locale.
Inferring locale from email, request headers, IP address, or current mobile state
would be unreliable and would expand privacy surface.

The template contains:

- a bilingual subject;
- English plain-text security guidance;
- Russian plain-text security guidance;
- English HTML content;
- Russian HTML content;
- the exact trusted reset link;
- the exact ISO-8601 UTC expiry time;
- guidance to ignore an unrequested reset.

The template does not contain:

- the account email inside message copy;
- display name or identity;
- provider name;
- internal error or status;
- device, IP, location, or request metadata;
- analytics pixels, remote images, attachments, or tracking links.

Dynamic URL and expiry content is HTML-escaped. Subject, plain text, and HTML are
independently bounded. Template construction failures are constant and
non-reflective.

A later product decision may introduce an explicitly persisted account locale.
That requires its own schema, sync, privacy, migration, and fallback review; this
adapter must not invent it.

## Idempotency boundary

The `Idempotency-Key` is deterministic for one recipient/token pair and changes
when either changes. It is derived from a SHA-256 digest and does not contain the
raw email or token.

This allows a later runtime to retry an ambiguous transport attempt without
creating a different provider request identity. The current source slice does
not implement retries or network calls.

The existing password-reset service still owns token creation, cooldown,
undelivered-token invalidation, reset consumption, replay rejection, password
change, and all-session revocation. Provider idempotency does not replace those
domain contracts.

## Success response boundary

The strict parser accepts only a bounded JSON object containing:

```json
{ "id": "<bounded-provider-message-id>" }
```

It rejects:

- empty bodies;
- malformed JSON;
- missing or empty IDs;
- IDs with whitespace or unsupported characters;
- unknown fields;
- responses above 16 KiB.

The parsed provider message ID is needed only to prove contract-valid success in
a later runtime. It must not be persisted in password-reset tokens, public DTOs,
capabilities, logs, analytics, or user-visible state without a separate bounded
operational requirement.

## Failure and retry boundary

Resend documents standard HTTP classes and provider error types including
validation/authentication failures, idempotency conflicts, quota/rate limiting,
security failures, and server failures.

This contract-only slice does not parse provider error messages or implement
retries. A later runtime must:

- use the shared bounded provider HTTP transport;
- accept only the fixed Resend endpoint;
- validate `application/json` success responses;
- treat timeout, network failure, rate limiting, supported transient conflicts,
  and server failures according to an explicit bounded retry policy;
- treat authentication, sender verification, validation, security, malformed
  success, and contract drift as terminal or unavailable according to the
  provider factory/readiness contract;
- ignore provider error messages and retain only bounded error identifiers when
  required for classification;
- never reflect provider payloads, email, reset URL, token, API key, sender,
  endpoint, or response body into errors or logs;
- preserve password-reset-service invalidation of tokens after final delivery
  failure.

No hidden runtime retry is authorized by this document.

## Conformance boundary

Deterministic tests cover:

- fixed HTTPS endpoint and method;
- required Bearer, content-type, idempotency, and user-agent headers;
- exact bounded JSON fields;
- bilingual plain-text and HTML template content;
- trusted reset-link construction and HTML escaping;
- stable non-token idempotency keys;
- unsafe API key, email, token, expiry, and link-base rejection;
- API-key non-disclosure from the body and contract errors;
- strict bounded success parsing;
- malformed, unknown-field, invalid-ID, empty, and oversized response rejection.

Tests make no network calls and require no credentials, provider account, sender
domain, or DNS configuration.

## Remaining P5 source work

Before Resend can become source-ready:

1. add exactly one bounded Resend transport attempt through the shared provider
   HTTP boundary;
2. add explicit provider status/error classification and bounded retry ownership;
3. map final success/failure into the existing `PasswordResetDelivery` contract;
4. add deterministic timeout, network, cancellation, rate-limit, idempotency,
   terminal/auth/configuration, malformed-response, and secret/token/plaintext
   non-disclosure conformance;
5. add strict backend configuration and composition-root support;
6. replace the generic `external_http` selector with the documented Resend
   selector only after the runtime is complete;
7. update production source-support validation and password-reset readiness only
   after complete adapter/factory conformance;
8. complete mobile app/universal-link source configuration and release-grade
   token/navigation/accessibility tests;
9. keep sender-domain/DNS setup, provider credentials, real email delivery,
   deployment, physical-device link validation, and production activation
   external.

No production or staging activation is authorized by this document.
