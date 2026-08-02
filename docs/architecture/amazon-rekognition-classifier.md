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
- one injected bounded HTTP transport call;
- optional bounded circuit containment;
- provider-specific throttling classification;
- mapping into the existing provider-neutral media moderation result contract.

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
- width, height, and attempt must be positive safe integers;
- call-context attempt must match input attempt and remain within `1..3`;
- call timeout must remain within the shared transport bounds;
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

## Transport and failure mapping

The classifier performs exactly one transport attempt. Existing worker and
provider-runner boundaries retain retry ownership.

Transport mapping:

- caller cancellation -> `cancelled`, terminal;
- timeout -> `timeout`, retryable;
- network failure -> `network_error`, retryable;
- oversized or malformed response -> `invalid_response`, terminal;
- open circuit -> `circuit_open`, retryable with bounded retry delay;
- HTTP `429` -> `rate_limited`, retryable;
- generic shared retryable status -> `network_error`, retryable;
- generic terminal status -> `provider_rejected`, terminal;
- invalid endpoint, signing configuration, or transport request ->
  `classifier_unavailable`, terminal.

Rekognition documents throughput and throttling exceptions that can arrive as
HTTP `400`. The adapter reads only bounded `__type`, `code`, or `Code` fields,
normalizes only an exception identifier, and promotes
`ProvisionedThroughputExceededException` and `ThrottlingException` to
retryable `rate_limited` outcomes. This promotion occurs before circuit
accounting. Messages and all other provider fields are ignored.

Retry delays are capped to the existing media provider result maximum of five
minutes. The adapter does not sleep or retry internally.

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

## Metadata retention

A successful provider result retains only:

- provider name;
- moderation model version;
- internal parser version;
- moderation policy version;
- bounded latency;
- bounded attempt.

The runtime does not retain raw responses, error messages, image bytes,
credentials, signed headers, endpoints, canonical requests, signatures, or OCR
plaintext.

## Conformance boundary

Deterministic tests cover:

- exact request metadata and JSON;
- image, call-context, and version bounds;
- strict moderation model v7 parsing;
- hierarchy, duplicate, unknown-label, and model-drift rejection;
- deterministic internal mapping;
- pinned endpoints and endpoint-injection rejection;
- fixed-vector Rekognition SigV4 signing;
- temporary security-token signing;
- one-call transport composition;
- success metadata;
- provider-specific HTTP `400` throttling promotion;
- shared retryable and terminal statuses;
- rate-limit bounding;
- cancellation, timeout, network, oversize, malformed-response, and
  circuit-open mapping;
- credential and raw-provider-detail non-disclosure.

Tests inject transport, clocks, and circuit state. They make no network calls
and require no real credentials.

## Remaining work

Before classifier source readiness can change:

1. review the runtime adapter and full CI evidence;
2. select and implement the OCR provider contract and runtime boundary;
3. add both providers only in the backend composition root;
4. add environment-schema support without committing credentials;
5. update production source-support validation only when both required
   providers are complete;
6. keep managed-media capabilities disabled until explicit staging
   configuration and P4 calibration are complete.

No production or staging activation is authorized by this document.
