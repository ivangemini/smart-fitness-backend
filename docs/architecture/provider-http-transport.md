# Provider HTTP Transport

## Status

This document defines the first Provider and Release Readiness P3 source boundary: a backend-only bounded HTTP transport and failure-containment foundation for future classifier and OCR adapters.

The transport is not wired to a classifier or OCR provider in this slice. `external_http` remains source-unavailable in production validation, classifier and OCR readiness remain false, and managed-media product capabilities remain disabled.

No credential, provider account, real provider call, deployment, worker activation, or environment change is part of this boundary.

## Layering

The module lives under `src/modules/provider-http` and is independent from routes, repositories, media lifecycle services, and provider-specific payload schemas.

Responsibilities:

- validate bounded HTTPS requests;
- combine caller cancellation with a bounded timeout;
- prevent automatic redirects;
- enforce request and response byte limits;
- normalize HTTP status into bounded transport classifications;
- parse bounded standard rate-limit metadata;
- emit generic redacted transport errors;
- provide optional bounded circuit containment.

Non-responsibilities:

- selecting a classifier or OCR provider;
- constructing provider-specific payloads;
- parsing provider-specific JSON;
- mapping categories into internal moderation signals;
- retrying provider requests;
- changing worker attempts, leases, state versions, or moderation policy;
- logging request URLs, headers, bodies, responses, or credentials.

## Request contract

Supported methods:

- `GET` without a body;
- `POST` with an optional bounded body.

Bounds:

- HTTPS only;
- no URL credentials or fragments;
- URL length at most `2048` characters;
- timeout from `100` to `30000` milliseconds;
- request body at most `16 MiB`;
- response body at most `4 MiB` and additionally bounded by each request;
- at most `32` caller headers;
- header values at most `8192` characters;
- no CR/LF in header values;
- caller cannot set `Host`, `Content-Length`, `Transfer-Encoding`, or `Connection`.

The transport sets `Accept-Encoding: identity` unless supplied and uses fetch with:

- `redirect: manual`;
- `cache: no-store`;
- `credentials: omit`;
- an internal abort signal combining timeout and caller cancellation.

## Response contract

The transport returns only:

- integer HTTP status;
- classification;
- bounded content type;
- bounded response bytes;
- bounded rate-limit metadata.

Classifications:

- `success`: `2xx`;
- `retryable_failure`: `408`, `425`, `429`, `500`, `502`, `503`, `504`;
- `terminal_failure`: other valid `3xx`, `4xx`, and `5xx` responses.

Redirect responses are never followed. They are returned as terminal failures so a provider adapter cannot silently send credentials or media to a different origin.

Transport errors:

- `invalid_request`;
- `cancelled`;
- `timeout`;
- `network_error`;
- `response_too_large`;
- `invalid_response`;
- `circuit_open`.

Only timeout, network error, and open-circuit failures are marked retryable. The error message is constant and contains no URL, host, header, body, provider response, or credential.

## Rate-limit metadata

The parser recognizes bounded standard or common interoperable headers:

- `Retry-After` as delta seconds or HTTP date;
- `RateLimit-Remaining` or `X-RateLimit-Remaining`;
- `RateLimit-Reset` as delta seconds;
- `X-RateLimit-Reset` as Unix epoch seconds.

Invalid, negative, past, or ambiguous values are ignored. Retry and reset delays are capped at one hour. Provider-specific headers remain the responsibility of a selected adapter and must not be added to the domain contract.

## Retry ownership

The transport performs exactly one fetch attempt.

Future classifier and OCR adapters will return transport outcomes to the existing provider runner, which already owns bounded attempts and worker-level failure mapping. Adding retries inside the transport would multiply attempts and make lease duration less predictable.

A future adapter must not retry around both the transport and the provider runner.

## Circuit containment

`ProviderHttpCircuitBreaker` is optional and instance-local. It contains no provider identity or endpoint.

Configuration bounds:

- failure threshold: `1` to `10`;
- open duration: `1000` to `300000` milliseconds.

Behavior:

- only retryable transport errors and retryable HTTP classifications increase the failure count;
- terminal HTTP responses are returned and close/reset the circuit because they prove the provider is reachable and must not hide persistent request or configuration problems;
- an open circuit rejects without calling the provider;
- after the open period, one half-open probe is allowed;
- concurrent probes are rejected;
- a successful or terminal probe closes the circuit;
- a retryable probe failure reopens it;
- non-retryable local failure during a probe does not falsely close the circuit.

The snapshot contains only state, consecutive failure count, and retry delay.

## Cancellation and timeout

Caller cancellation and timeout are distinguishable:

- a pre-aborted or later caller signal maps to `cancelled` and is not retryable;
- the internal timer maps to `timeout` and is retryable;
- unknown fetch rejection maps to `network_error` and is retryable.

The timer and caller listener are always removed. Response streaming remains bounded and is cancelled when the byte limit is exceeded.

## Conformance coverage

Deterministic tests cover:

- success response and request options;
- redirect blocking;
- retryable and terminal status classification;
- standard and common rate-limit parsing;
- malformed or past rate-limit metadata;
- declared and streamed response-size overflow;
- malformed response metadata;
- timeout and external cancellation;
- network failure;
- unsafe URL, headers, bounds, method/body combinations, and oversized request body;
- generic secret-free errors;
- circuit threshold, open state, half-open probe, recovery, and retryable reopen;
- terminal response visibility;
- strict circuit option bounds and privacy-safe snapshots.

Tests use injected fetch implementations and make no network calls.

## Remaining P3 work

This transport boundary does not complete P3.

Remaining source work includes:

- selected classifier request and strict response parser;
- selected OCR request and strict response parser;
- mapping selected provider outputs into existing internal classifier and OCR contracts;
- retaining bounded provider/model/parser metadata without raw payloads or OCR plaintext;
- adapter conformance coverage for unknown categories, duplicate values, malformed JSON, retryable and terminal transport outcomes, cancellation, stale worker behavior, and secret non-disclosure;
- composition-root readiness only after selected adapters exist;
- authorized staging calibration through P4 before product activation.

Provider selection is required before provider-specific parsers can be completed. No API key or real provider call is required for this transport boundary.
