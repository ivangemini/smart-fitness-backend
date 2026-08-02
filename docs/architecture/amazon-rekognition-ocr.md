# Amazon Rekognition OCR Boundary

## Status

This document defines the selected Provider and Release Readiness P3 OCR source
boundary.

Selected provider and operation:

- provider: Amazon Rekognition;
- operation: `DetectText`;
- API family: AWS JSON 1.1;
- image transfer: JPEG request bytes, not an S3 object reference;
- text model major: `3`;
- explicit word confidence threshold: `80`.

The source boundary contains deterministic request construction, strict response
validation, trusted endpoint construction, service-correct Signature Version 4,
exactly one bounded HTTP/circuit attempt per provider invocation, and mapping to
the existing provider-neutral OCR result contract.

It does not add credentials, provider accounts, SDK dependencies, real network
calls, environment configuration, provider factory support, production source
readiness, managed-media enablement, worker activation, deployment, or staging
calibration.

## Selection rationale

`DetectText` uses the same Rekognition service, endpoints, AWS JSON transport,
and SigV4 scope as the merged classifier while keeping a separate request,
parser, result mapper, and conformance suite.

The documented synchronous contract accepts JPEG or PNG bytes up to 5 MiB,
returns line and word records, detects at most 100 words, and includes a text
model version. The existing normalized moderation master is JPEG, so the OCR
adapter accepts only the existing internal JPEG input contract.

This is an API-contract decision, not an infrastructure or commercial
commitment.

## Request contract

The request is fixed to:

```text
POST /
content-type: application/x-amz-json-1.1
x-amz-target: RekognitionService.DetectText
```

The JSON body contains only:

```json
{
  "Filters": {
    "WordFilter": {
      "MinConfidence": 80
    }
  },
  "Image": {
    "Bytes": "<base64 JPEG bytes>"
  }
}
```

Bounds and invariants:

- internal schema and OCR parser versions must match;
- MIME must be `image/jpeg`;
- bytes must be non-empty and at most 5 MiB;
- width and height must be positive safe integers;
- provider-runner attempt must be positive and runtime-bounded to `1..3`;
- callers cannot select S3 objects, regions of interest, confidence thresholds,
  arbitrary targets, paths, methods, endpoints, headers, or provider JSON;
- the response byte budget is 256 KiB.

The explicit confidence threshold avoids relying on an unversioned provider
default and reduces low-confidence OCR noise before deterministic text
moderation.

## Response contract

A successful response must be HTTP `200` with media type
`application/x-amz-json-1.1` and contain only:

- `TextDetections`;
- `TextModelVersion`.

Each detection accepts only documented fields:

- bounded confidence;
- non-empty bounded detected text;
- unique non-negative identifier;
- `LINE` or `WORD` type;
- nullable or absent parent for a line;
- required parent line identifier for a word;
- optional strict bounded geometry.

The parser rejects:

- malformed JSON or unknown fields;
- duplicate identifiers;
- orphan words or words parented to non-lines;
- parent identifiers on line records;
- more than 100 word records;
- invalid confidence, geometry, type, identifiers, or control characters;
- aggregate internal text over 5000 characters;
- response bodies over 256 KiB;
- malformed model versions or model major other than `3`.

## Text projection

Rekognition returns both line and word records. Projecting both would duplicate
content sent to text moderation. The adapter therefore:

1. validates every line and word record and all parent relationships;
2. sorts line records by identifier;
3. trims and collapses internal whitespace per line;
4. joins lines with a single newline;
5. validates the existing internal OCR output schema.

Word records are structural evidence only and are not duplicated into the
projected text. An empty detection array produces an empty OCR string.

OCR plaintext exists only in the transient provider result required by the
existing text-moderation pipeline. The existing worker persists only bounded
hash, length, moderation decision, reason codes, provider/model identifiers,
and attempt/latency metadata. This adapter does not log or retain plaintext.

## Endpoint and signing boundary

The OCR adapter reuses the merged pinned Rekognition region set and constructs
only standard HTTPS endpoints:

```text
https://rekognition.<region>.amazonaws.com/
```

The shared Rekognition signer now accepts only two approved targets:

- `RekognitionService.DetectModerationLabels`;
- `RekognitionService.DetectText`.

It still rejects arbitrary AWS JSON operations. Signing remains scoped to
`<date>/<region>/rekognition/aws4_request`, with the exact body hash and fixed
canonical path `/`.

## Retry and failure boundary

The OCR provider performs exactly one transport attempt for each
`extractText(input)` invocation. It does not retry, sleep, alter attempts, or
own worker leases.

`runMediaOcr` remains the retry owner and validates completed output through the
existing strict internal schema.

Failure mapping:

- transport timeout -> `ocr_timeout`, retryable;
- network failure, circuit open, or transport cancellation ->
  `ocr_retry_exhausted`, retryable;
- oversized or malformed transport response -> `ocr_invalid_result`, terminal;
- invalid request, endpoint, signing, or runtime configuration ->
  `ocr_unavailable`, retryable;
- generic retryable HTTP response -> `ocr_retry_exhausted`, retryable;
- generic terminal HTTP response -> `ocr_non_retryable_failure`, terminal;
- invalid media type, malformed success payload, relationship failure, or model
  drift -> `ocr_invalid_result`, terminal.

Rekognition throughput errors can use HTTP `400`. The adapter reads only bounded
`__type`, `code`, or `Code` values and promotes only documented throttling
identifiers before circuit accounting. Provider messages are ignored.

## Privacy and conformance

The adapter never returns or logs credentials, canonical requests, signatures,
signed headers, endpoints, image bytes, raw provider payloads, provider
messages, or OCR plaintext in errors.

Deterministic no-network tests cover:

- exact request JSON and operation target;
- image, version, geometry, identifier, relationship, word-count, response-size,
  text-size, and model-major bounds;
- line-only projection and empty text;
- endpoint and SigV4 composition;
- success, throttling, retryable HTTP, terminal HTTP, timeout, network, circuit,
  malformed response, and invalid configuration outcomes;
- exactly one transport call per provider invocation;
- runner-owned retry followed by success;
- credential, provider-message, and OCR-text non-disclosure.

## Remaining work

Before managed-media providers can become source-ready:

1. obtain exact-head review and full CI evidence for this OCR boundary;
2. compose classifier and OCR only in the backend application root;
3. add environment-schema support without committing credentials;
4. update production source-support validation only when both providers remain
   complete and green;
5. keep product capabilities disabled until explicit staging configuration and
   P4 calibration are complete.

No production or staging activation is authorized by this document.
