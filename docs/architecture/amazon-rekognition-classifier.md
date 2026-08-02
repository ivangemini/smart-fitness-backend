# Amazon Rekognition Classifier Contract

## Status

This document defines the selected provider contract for the first
provider-specific Provider and Release Readiness P3 classifier slice.

Selected provider and operation:

- provider: Amazon Rekognition Image;
- operation: `DetectModerationLabels`;
- base moderation model only;
- API family: AWS JSON 1.1;
- image transfer: request bytes, not an S3 object reference.

This source boundary contains only deterministic request construction, strict
response parsing, taxonomy validation, and mapping into the existing
provider-neutral media moderation contract.

It does not add credentials, provider accounts, network calls, AWS SDK
dependencies, signing, endpoint configuration, provider factory support,
readiness, product enablement, worker activation, deployment, or staging
calibration.

## Selection rationale

Rekognition was selected because one backend provider can later cover both
image moderation and OCR, while keeping provider payloads behind adapters. Its
image APIs accept JPEG bytes, return explicit model versions, and expose a
hierarchical moderation taxonomy with confidence values.

The repository already contains bounded HTTPS transport and SigV4 concepts.
This reduces future authentication and transport surface, but the existing S3
signer is intentionally S3-specific and is not reused as a Rekognition signer
in this slice.

The selection is an API-contract decision, not an infrastructure or commercial
commitment. A later source slice may still stop before activation if endpoint,
credential, cost, residency, or calibration requirements are not satisfied.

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
- no S3 object reference, custom moderation adapter, human loop configuration,
  or caller-selected confidence threshold is emitted;
- the response byte budget is `256 KiB`, below the shared provider HTTP
  transport maximum;
- request construction does not accept an endpoint, region, credential,
  header override, or arbitrary provider JSON.

The request builder returns endpoint-relative operation metadata. A later
adapter slice must add a trusted region-derived HTTPS endpoint and a
service-correct SigV4 signature before invoking the shared provider HTTP
transport.

## Response contract

The strict parser accepts only:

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

Provider payloads are never returned, logged, or included in errors. Contract
errors have a constant message and bounded code.

## Taxonomy mapping

The parser pins the documented Rekognition moderation version 7 hierarchy.
Unknown future labels fail closed until reviewed and added deliberately.

Mapped internal categories:

- `Explicit`, explicit nudity descendants, explicit sexual activity, and sex
  toys -> `sexual_explicit`;
- non-explicit nudity and its direct nudity descendants -> `nudity`;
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

The adapter does not emit any fitness context. Rekognition moderation labels do
not prove that an image is an adult gym photo, progress photo, bodybuilding
stage image, fitness pose, or sportswear used in a fitness context. Emitting a
fitness context without that evidence would weaken the existing deterministic
policy.

Current internal policy has no direct image category for alcohol,
drugs/tobacco, gambling, or rude gestures. Those documented version 7 labels
are structurally accepted but do not create an unrelated internal signal.
Changing that behavior requires an explicit media policy version, not an
adapter-only change.

Rekognition moderation does not establish:

- possible minor safety;
- personal data exposure;
- spam or scam;
- fitness context.

Those gaps remain visible. OCR and any later dedicated checks must use their
own selected contracts; this classifier slice must not infer unsupported
signals.

## Confidence and severity mapping

Confidence bands:

- `90..100` -> `high`;
- `75..<90` -> `medium`;
- `50..<75` -> `low`;
- below `50` -> `none`.

The request threshold is fixed at `50`, but the parser still validates the full
provider range.

Severity is deterministic and category-specific:

- explicit sexual content and self-harm -> `critical`;
- nudity, graphic violence, and hate symbols -> `high`;
- sexualized presentation -> `medium`;
- weapon-only and crash-only signals -> `medium`.

When multiple labels map to one internal category, the output retains the
highest confidence band and highest severity. Category ordering follows the
existing internal contract.

## Version and metadata retention

The parser returns:

- internal schema version;
- internal classifier parser version;
- existing media policy version;
- provider moderation model version;
- bounded internal signals and contexts.

A later provider implementation may record only the bounded provider name,
model version, parser version, policy version, latency, and attempt through the
existing result contract. It must not retain raw responses, image bytes,
credentials, signed headers, endpoints, or OCR plaintext.

## Conformance boundary

Deterministic tests cover:

- exact request metadata and JSON;
- image and version bounds;
- strict version 7 parsing;
- hierarchy and duplicate rejection;
- unknown label and model drift rejection;
- custom-adapter and unknown-field rejection;
- deterministic internal mapping;
- intentionally unmapped current taxonomy;
- response byte bounds;
- constant non-reflective errors.

Tests make no network calls and require no credentials.

## Remaining work

Before this provider can be source-ready:

1. add a trusted region-derived Rekognition endpoint contract;
2. add service-correct SigV4 signing for `rekognition`;
3. compose one signed request through the shared bounded provider HTTP
   transport;
4. map transport outcomes into existing bounded provider result failures;
5. add cancellation, timeout, rate-limit, terminal/retryable status,
   circuit-open, stale-worker, and secret non-disclosure conformance;
6. add configuration and composition-root support only after the complete
   adapter is green;
7. keep classifier readiness and managed-media capabilities disabled until all
   source and operational gates are satisfied.

No production or staging activation is authorized by this document.
