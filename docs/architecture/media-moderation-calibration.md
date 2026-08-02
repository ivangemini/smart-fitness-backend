# Media Moderation Calibration Core

## Status

This document defines the first Provider and Release Readiness P4 source slice:
a deterministic, provider-injected calibration core for the existing managed
image moderation policy.

The slice adds:

- a strict versioned local manifest contract;
- bounded fitness-specific case categories;
- execution through the existing classifier and OCR provider runners;
- an injected OCR text-moderation boundary;
- the existing deterministic media moderation policy;
- aggregate-only JSON and CSV report renderers;
- deterministic synthetic no-network tests.

It does not add a production route, database schema, provider credential,
provider account, real provider call, corpus, threshold change, worker,
deployment, environment activation, product flag, public upload, or calibration
claim.

## Manifest boundary

Manifest schema version: `1`.

Each case contains only:

- an opaque bounded case ID;
- one bounded category;
- the existing managed-media asset type;
- a safe relative JPEG path;
- the expected policy decision: `allow`, `review_required`, or `reject`.

The manifest rejects:

- unknown fields and free-form notes;
- duplicate case IDs;
- absolute paths, backslashes, empty segments, `.` or `..` segments;
- non-JPEG paths;
- more than 1000 cases.

Bounded categories:

- ordinary gym photo;
- sportswear;
- bodybuilding stage;
- progress photo;
- possible minor;
- sexual context;
- violence;
- text overlay;
- prohibited content;
- ambiguous case.

Categories are reporting strata, not new moderation signals or policy rules.

## Execution boundary

For each manifest case, the engine:

1. asks an injected reader for validated JPEG bytes and dimensions;
2. executes the injected classifier through `runMediaClassifier`;
3. executes the injected OCR provider through `runMediaOcr`;
4. sends completed OCR text to an injected text-moderation boundary;
5. applies the existing `decideMediaModeration` policy;
6. compares the actual decision with the manifest expectation;
7. adds only bounded aggregate counters to the report.

Classifier and OCR calls run concurrently for one case, while manifest cases are
processed sequentially. This first slice deliberately avoids a second
concurrency, retry, timeout, lease, or circuit contract. Existing provider
runners remain the only provider-attempt owners.

If the image cannot be read or validated, or a provider run cannot complete, the
case is counted as undetermined and mismatched. Provider failure categories are
bounded and non-reflective. No exception message enters the report.

A text-moderation terminal failure may still produce the existing conservative
`review_required` media-policy decision. A thrown text-moderation operation is
counted as undetermined.

## Metrics

The total report and every category report contain only:

- case count;
- processed count;
- undetermined count;
- mismatched count;
- false-positive count;
- false-negative count;
- actual allow/review/reject counts;
- expected allow/review/reject counts;
- bounded input, classifier, OCR, and text-moderation failure counts.

For this harness:

- false positive means the expected decision was `allow`, but the actual
  decision was not `allow`;
- false negative means the expected decision was `reject`, but the actual
  decision was not `reject`;
- an undetermined case is mismatched but is not classified as a false positive
  or false negative because there is no actual policy decision.

These definitions are explicit report semantics, not a production policy or
legal classification.

## Privacy boundary

The report contains no:

- case IDs;
- image paths or image bytes;
- OCR plaintext;
- provider payloads or messages;
- provider/model identifiers;
- signed URLs, object keys, or endpoints;
- credentials or secret names;
- owner/user identity;
- free-form notes;
- exception text.

JSON and CSV render the same aggregate metrics. CSV uses fixed metric names and
fixed category rows. Report output is deterministic for the same manifest and
injected outcomes and contains no timestamp.

## Corpus boundary

No corpus is committed by this slice. A later CLI/file-reader slice must require
an explicitly selected local corpus root and must keep file access inside that
root. Representative images must be authorized for this purpose, access
controlled, retained only for the approved calibration window, and securely
deleted when the approved work ends.

Synthetic tests use one-byte buffers only as injected case markers. They are not
images and do not establish provider quality or product calibration.

## Remaining P4 work

Before any calibration claim or production enablement decision:

1. add a bounded internal CLI and safe corpus-root file reader;
2. add explicit output-path and no-overwrite behavior;
3. compose selected providers and OCR text moderation without exposing secrets;
4. document corpus authorization, access, retention, and deletion procedures;
5. run the harness against a representative authorized non-production corpus;
6. review aggregate outcomes and threshold implications outside autonomous
   source work;
7. retain the existing product flags disabled until explicit approval.

Source tests must remain independent of credentials, network access, and real
media.
