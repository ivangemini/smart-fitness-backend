# Amazon Rekognition Classifier Contract

## Status

This document defines the selected Provider and Release Readiness P3 image
classifier boundary.

Selected provider and operation:

- provider: Amazon Rekognition Image;
- operation: `DetectModerationLabels`;
- base moderation model only;
- API family: AWS JSON 1.1;
- image transfer: request bytes, not an S3 object reference.

The source boundary now contains:

- deterministic request construction;
- strict response and taxonomy parsing;
- trusted region-derived standard HTTPS endpoints;
- service-correct Signature Version 4 signing for `rekognition`;
- exactly one injected bounded HTTP transport call per provider invocation;
- optional bounded circuit containment;
- provider-specific throttling classification;
- mapping into the existing media classifier provider result contract.

It does not add credentials, provider accounts, SDK dependencies, real network
calls, environment configuration, provider factory support, production
readiness, product enablement, worker activation, deployment, or staging
calibration.

## Selection rationale

Rekognition was selected because one backend provider can later cover both
image moderation and OCR while provider payloads remain behind adapters. Its
image APIs accept JPEG bytes, return explicit model versions, and expose a
hierarchical moderation taxonomy with confidence values.

The repository already contains a bounded provider HTTP transport and an
S3-specific SigV4 implementation. The classifier uses a separate signer so S3
canonical path, query, presigning, bucket, and unsigned-payload assumptions do
not leak into Rekognition requests.

The selection is an API-contract decision, not an infrastructure or commercial
commitment. Activation may still stop if credential, cost, residency,
calibration, or operational requirements are not satisfied.

## Request contract

Operation metadata:

- service: `rekognition`;
- operation: `DetectModerationLabels`;
- method: `POST`;
- endpoint-relative path: `/`;
- content type: `application/x-amz-json-1.1`;
- target: `RekognitionService.DetectModerationLabels`.

Request JSON:

```json
{
  "Image": {
    "Bytes": "<base64 JPEG bytes>"
  },
  "MinConfidence": 50
}
```

Bounds and invariants:

- input must use the existing media schema, parser, and policy versions;
- input MIME must be `image/jpeg`;
- image bytes must be non-empty and at most `5 MiB`;
- width and height must be positive safe integers;
- provider-runner attempt must remain within `1..3`;
- configured transport timeout must remain within shared transport bounds;
- no S3 object reference, custom moderation adapter, human loop configuration,
  or caller-selected confidence threshold is emitted;
- the response byte budget is `256 KiB`;
- callers cannot override the endpoint, path, method, target, content type,
  service name, signing scope, or arbitrary provider JSON.

## Endpoint boundary

The runtime constructs only standard endpoints in the form:

```text
https://rekognition.<region>.amazonaws.com/
```

Regions are pinned to the documented Rekognition Image endpoint set that
supports `DetectModerationLabels`. The runtime does not accept arbitrary region
syntax, endpoint URLs, ports, credentials in URLs, FIPS aliases, dual-stack
aliases, private endpoints, or redirects.

Canada Central is deliberately excluded because its current Rekognition
operation subset does not include `DetectModerationLabels`. Adding a region or
endpoint variant requires an explicit source change and conformance update.

## Signature Version 4 boundary

The signer uses:

- algorithm: `AWS4-HMAC-SHA256`;
- service: `rekognition`;
- credential scope: `<date>/<region>/rekognition/aws4_request`;
- canonical URI: `/`;
- empty canonical query;
- SHA-256 hash of the exact JSON body;
- authorization-header authentication.

Signed headers are:

- `content-type`;
- `host`;
- `x-amz-content-sha256`;
- `x-amz-date`;
- optional `x-amz-security-token`;
- `x-amz-target`.

`host` participates in the canonical request but is not supplied to the shared
fetch transport, which derives the HTTP Host header from the trusted URL.
Credentials are runtime constructor inputs only. The signer validates bounded
access-key, secret-key, session-token, date, and request invariants and returns
constant non-reflective errors.

## Response contract

The strict success parser accepts only:

- `ModerationLabels`;
- `ModerationModelVersion`;
- optional `ContentTypes`.

Each moderation label must contain exactly:

- `Name`;
- `ParentName`;
- `TaxonomyLevel`;
- `Confidence`.

Each content type must contain exactly:

- `Name`;
- `Confidence`.

The parser rejects:

- malformed JSON;
- unknown top-level or nested fields;
- missing required fields;
- duplicate moderation label names;
- duplicate content type names;
- confidence outside `0..100`;
- taxonomy levels outside `1..3`;
- unknown taxonomy names;
- name, parent, or taxonomy-level mismatches;
- custom `ProjectVersion` responses;
- human-loop output;
- model versions outside moderation major version `7`;
- responses over `256 KiB`.

A successful runtime response must also be HTTP `200` with media type
`application/x-amz-json-1.1`.

Provider payloads are never returned, logged, or included in errors.

## Retry ownership and timeout boundary

The classifier provider performs exactly one transport attempt for each
`classifyImage(input)` invocation. It does not sleep, retry, or change the
input attempt.

The existing `runMediaClassifier` service owns provider attempts:

- it assigns attempts `1..3` within its configured bound;
- it applies an outer bounded Promise timeout per attempt;
- it retries only thrown operations, runner timeouts, or provider results marked
  retryable;
- it validates completed output through the existing strict internal schema;
- it stops on terminal or unavailable results according to the existing runner
  contract.

The Rekognition adapter also supplies its own bounded timeout to the shared HTTP
transport. Composition must keep the transport timeout at or below the runner
attempt timeout so an abandoned outer timeout cannot leave a long-lived
request.

The current `MediaClassifierProvider` interface has no caller-supplied
`AbortSignal`. Therefore this adapter does not claim caller-cancellation
propagation. The shared transport still owns its internal timeout signal. A
future cancellation contract requires an explicit provider-interface change,
not an adapter-local invention.

## Provider result mapping

The provider returns the existing `MediaClassifierProviderResult` union.

Success:

- `status: completed`;
- bounded provider identifier `amazon_rekognition`;
- provider moderation model version;
- bounded latency;
- strict internal classifier output as `unknown` for runner validation.

Failures:

- transport timeout -> `timeout` / `classifier_timeout` / retryable;
- network failure, open circuit, or transport cancellation ->
  `retryable_failure` / `classifier_retry_exhausted` / retryable;
- oversized or malformed transport response ->
  `failed` / `classifier_invalid_result` / terminal;
- invalid transport request, endpoint, signer, or runtime configuration ->
  `unavailable` / `classifier_unavailable` / retryable;
- generic retryable HTTP response ->
  `retryable_failure` / `classifier_retry_exhausted` / retryable;
- generic terminal HTTP response ->
  `failed` / `classifier_non_retryable_failure` / terminal;
- invalid HTTP-200 media type, malformed body, unknown taxonomy, or model drift
  -> `failed` / `classifier_invalid_result` / terminal.

The existing provider result has no retry-delay field. Rate-limit headers remain
bounded by the shared HTTP transport but are not projected into media provider
results.

Rekognition documents throughput and throttling exceptions that can arrive as
HTTP `400`. The adapter reads only bounded `__type`, `code`, or `Code` fields,
normalizes only an exception identifier, and promotes
`ProvisionedThroughputExceededException` and `ThrottlingException` to a
retryable response before circuit accounting. Messages and all other provider
fields are ignored.

## Taxonomy mapping

The parser pins the documented Rekognition moderation version 7 hierarchy.
Unknown future labels fail closed until reviewed and added deliberately.

Mapped internal categories:

- `Explicit`, explicit nudity descendants, explicit sexual activity, and sex
  toys -> `sexual_explicit`;
- non-explicit nudity and direct nudity descendants -> `nudity`;
- obstructed intimate parts, kissing, and swimwear/underwear ->
  `sexualized_presentation`;
- violence, graphic violence, weapons, blood/gore, crashes, death, and related
  descendants -> `graphic_violence`;
- `Self-Harm` -> `self_harm`;
- hate-symbol descendants -> `hate_symbol`.

Risk contexts:

- explicit sexual activity -> `sexual_activity`;
- explicit content, sex toys, non-explicit intimate/kissing top-level content,
  and kissing -> `erotic_context`.

The adapter emits no fitness context. Rekognition moderation labels do not
prove gym, progress-photo, bodybuilding-stage, fitness-pose, or sportswear
context. Emitting such a context would weaken the existing deterministic
policy.

Current internal policy has no direct image category for alcohol,
drugs/tobacco, gambling, or rude gestures. Those documented version 7 labels
are structurally accepted but do not create unrelated internal signals.
Changing that behavior requires a policy version change.

Rekognition moderation does not establish:

- possible minor safety;
- personal data exposure;
- spam or scam;
- fitness context.

Those gaps remain visible. OCR and later dedicated checks must use their own
selected contracts.

## Confidence and severity mapping

Confidence bands:

- `90..100` -> `high`;
- `75..<90` -> `medium`;
- `50..<75` -> `low`;
- below `50` -> `none`.

Severity is deterministic and category-specific:

- explicit sexual content and self-harm -> `critical`;
- nudity, graphic violence, and hate symbols -> `high`;
- sexualized presentation -> `medium`;
- weapon-only and crash-only signals -> `medium`.

When multiple labels map to one internal category, the output retains the
highest confidence band and highest severity. Category ordering follows the
existing internal contract.

## Metadata and privacy boundary

The adapter itself returns only:

- provider identifier;
- moderation model version;
- bounded latency;
- strict internal classifier output or bounded failure metadata.

The existing runner and moderation worker remain responsible for validated
parser, policy, attempt, total latency, and persistence behavior.

The runtime does not retain raw responses, provider messages, image bytes,
credentials, signed headers, endpoints, canonical requests, signatures, or OCR
plaintext.

## Conformance boundary

Deterministic tests cover:

- exact request metadata and JSON;
- image, attempt, timeout, and version bounds;
- strict moderation model v7 parsing;
- hierarchy, duplicate, unknown-label, and model-drift rejection;
- deterministic internal mapping;
- pinned endpoints and endpoint-injection rejection;
- fixed-vector Rekognition SigV4 signing;
- temporary security-token signing;
- exactly one transport call per provider invocation;
- success result and latency;
- provider-specific HTTP `400` throttling promotion before circuit accounting;
- shared retryable, rate-limited, and terminal statuses;
- timeout, network, oversize, malformed-response, and circuit-open mapping;
- invalid attempt and runtime configuration rejection;
- runner-owned retry followed by successful strict output validation;
- credential and raw-provider-detail non-disclosure.

Tests inject transport, clocks, and circuit state. They make no network calls
and require no real credentials.

## Remaining work

Before classifier source readiness can change:

1. obtain exact-head review and full CI evidence for this runtime adapter;
2. select and implement the OCR provider contract and runtime boundary;
3. add both providers only in the backend composition root;
4. add environment-schema support without committing credentials;
5. update production source-support validation only when both required
   providers are complete;
6. keep managed-media capabilities disabled until explicit staging
   configuration and P4 calibration are complete.

No production or staging activation is authorized by this document.
