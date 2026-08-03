# Media Moderation Calibration

## Status

Provider and Release Readiness P4 source preparation now has three boundaries:

1. a deterministic provider-injected calibration core;
2. a bounded internal CLI and local filesystem boundary;
3. an operator-facing non-production runbook.

The source includes strict manifest parsing, safe local JPEG validation, existing
classifier/OCR/text-policy execution, aggregate JSON/CSV reporting, exclusive
private output, deterministic process states, synthetic no-network tests, and
operational procedures for authorization, preflight, review, retention,
deletion, and incident handling.

It does not include a committed corpus, real media, credential values, provider
account, real provider call, threshold change, production route, database
schema, worker schedule, deployment, product activation, public upload, or
calibration claim.

## Manifest boundary

Manifest schema version: `1`.

Each case contains only:

- an opaque bounded case ID;
- one bounded category;
- the existing managed-media asset type;
- a safe relative JPEG path;
- the expected policy decision: `allow`, `review_required`, or `reject`.

The manifest rejects unknown fields, free-form notes, duplicate IDs, absolute
paths, backslashes, empty segments, `.` or `..` segments, non-JPEG paths, and
more than 1000 cases.

Reporting categories are fixed to ordinary gym photos, sportswear, bodybuilding
stages, progress photos, possible minors, sexual context, violence, text
overlays, prohibited content, and ambiguous cases. They are report strata, not
new moderation signals or policy rules.

## Corpus filesystem boundary

The CLI requires:

- `--corpus-root <directory>`;
- `--manifest <relative-json-path>`;
- `--json-output <path>`;
- optional `--csv-output <path>`.

The corpus reader:

- canonicalizes the selected root;
- permits only safe relative manifest and image paths;
- rejects absolute paths, traversal, backslashes, missing segments, and
  unsupported extensions;
- walks every relative path component with `lstat` and rejects symbolic links;
- opens files with `O_NOFOLLOW`;
- accepts regular files only;
- limits the manifest to 256 KiB;
- limits each image to the stricter existing asset/provider byte bound;
- validates JPEG signature, declared bytes, decoding, dimensions, pixels, and
  asset-specific limits through the existing `SocialMediaImageValidator`.

Filesystem errors use constant codes and never include roots, paths, media
bytes, decoder text, or operating-system error details.

No corpus or media file is committed by this source phase.

## Execution boundary

For each case, the engine:

1. reads and validates the JPEG inside the selected root;
2. executes the configured classifier through `runMediaClassifier`;
3. executes the configured OCR provider through `runMediaOcr`;
4. moderates completed OCR text through a pure non-persisting boundary that
   reuses the existing preprocessing, provider output schema, and text policy;
5. applies the existing `decideMediaModeration` policy;
6. compares actual and expected decisions;
7. adds only aggregate counters to the report.

Classifier and OCR calls run concurrently for one case. Cases remain sequential.
The CLI observes `SIGINT` and `SIGTERM` through an abort signal before the next
case. An in-flight provider operation is allowed to settle because the current
provider interfaces do not accept caller cancellation.

Existing provider runners remain the only classifier/OCR attempt and timeout
owners. The pure OCR text boundary follows the existing enforcement, maximum
attempt, strict provider-output, deterministic-reject, unavailable, timeout,
invalid-result, and retryable/terminal semantics without persistence.

## Metrics

The total report and every category report contain only:

- case, processed, undetermined, and mismatched counts;
- false-positive and false-negative counts;
- actual and expected allow/review/reject counts;
- bounded input, classifier, OCR, and text-moderation failure counts.

For this harness, a false positive means expected `allow` but actual non-allow;
a false negative means expected `reject` but actual non-reject. An undetermined
case is mismatched but is not assigned either label because no policy decision
exists. These are explicit report semantics, not a legal classification or a
production threshold decision.

## Output boundary

JSON and optional CSV contain the same aggregate information. Output paths must
have existing canonical parent directories and must be distinct.

Each report file is:

- opened with exclusive no-overwrite creation;
- set to mode `0600`;
- written deterministically without timestamps;
- synchronized and closed;
- removed on partial write failure;
- rolled back if the optional second output cannot be created.

The process writes one versioned aggregate result to stdout on success or stderr
on failure. It contains only outcome, case count, processed count,
undetermined count, and mismatched count. Exit states are completed, invalid
arguments, unavailable configuration, failed, and interrupted.

## Privacy boundary

Reports and process output contain no:

- case IDs;
- corpus roots, manifest paths, image paths, or output paths;
- image bytes or hashes;
- OCR plaintext;
- provider payloads, messages, names, or model identifiers;
- signed URLs, object keys, endpoints, credentials, or secret names;
- owner/user identity;
- free-form notes;
- exception or operating-system error text.

Configuration is loaded through the existing strict environment boundary. The
selected classifier/OCR providers are used only when their existing privacy-safe
runtime states are ready. Credentials alone do not enable product capabilities.
The CLI opens no database and changes no lifecycle state.

## Operations boundary

`docs/operations/media-moderation-calibration.md` defines the source-prepared
operator procedure. It includes:

- explicit authorization and separation of corpus, operator, review, policy,
  deletion, and incident responsibilities;
- an isolated non-production host and canonical private workspace boundary;
- corpus lawful-purpose, provenance, access, minimization, retention, and
  deletion requirements;
- exact CLI invocation shape without credential arguments or destructive
  defaults;
- fail-closed commit, build, configuration, filesystem, output, and disk-space
  preflight;
- bounded exit-code handling without raw stderr, paths, media, OCR text, or
  provider details;
- interruption and full-run retry rules without retry multiplication;
- aggregate-only result review and separate threshold-decision ownership;
- private report handling, secure deletion verification, and accidental-media
  incident response;
- privacy-safe evidence requirements.

The runbook does not authorize or perform a run. It explicitly rejects using
synthetic tests as quality evidence and keeps case-level investigation outside
the aggregate report contract.

## External evidence boundary

Representative corpus execution remains external and requires explicit
authorization. Before execution, the authorized process must approve:

- lawful purpose and provenance for every image;
- access-controlled local storage;
- minimum personnel access;
- a bounded calibration window;
- retention and secure deletion dates;
- review and threshold-decision ownership;
- incident handling for accidental inclusion of unauthorized media;
- confirmation that output reports and operator evidence remain aggregate-only.

Synthetic tests generate tiny JPEG fixtures locally and inject deterministic
provider outcomes. They do not establish provider quality, product calibration,
provider-account access, quota behavior, latency, or production readiness.

## P4 source-completion boundary

Autonomous P4 source preparation is complete when this architecture document,
the calibration core and CLI, and the operations runbook are merged at exact
green SHAs.

The following remain external and are not completed by source preparation:

- corpus collection, transfer, or execution;
- credential and provider-account configuration;
- real classifier, OCR, or text-moderation calls;
- representative non-production aggregate evidence;
- provider quota and latency evidence;
- aggregate result review;
- threshold or policy proposals and approval;
- deployment, worker scheduling, product flags, public uploads, or production
  activation;
- any statement that moderation is calibrated or production-ready.

Product flags, workers, public uploads, and production activation remain
disabled until explicit approval after external evidence review.
