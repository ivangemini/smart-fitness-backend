# Media Moderation Calibration Operations

## Status and authorization boundary

This runbook documents the source-prepared, non-production operation of the
media moderation calibration CLI. It does not authorize:

- collecting or importing a corpus;
- using real user media;
- configuring credentials or provider accounts;
- making a real classifier, OCR, or text-moderation call;
- changing thresholds or moderation policy;
- deploying the backend or running migrations outside CI;
- scheduling workers;
- enabling managed-media capabilities or public uploads;
- claiming that moderation is calibrated or production-ready.

A representative run may occur only after a separate explicit authorization
identifies the environment, corpus purpose, responsible operators, approved
providers, retention window, reviewers, and deletion owner.

## Roles and separation of duties

Assign these responsibilities before any authorized run:

- **corpus owner** — confirms lawful purpose, provenance, authorization, and the
  approved retention window for every image;
- **operator** — prepares the isolated non-production host, performs preflight,
  invokes the CLI, and records only privacy-safe evidence;
- **results reviewer** — reviews aggregate JSON/CSV output without accessing
  source images unless separately authorized;
- **policy owner** — decides whether aggregate evidence justifies a later
  threshold or policy proposal;
- **deletion verifier** — confirms removal of the corpus, reports, and temporary
  files after the approved window;
- **incident owner** — handles accidental inclusion of unauthorized or
  unexpectedly sensitive media.

One person may hold more than one role only when the authorization record
explicitly permits it. Threshold or production-enable decisions must not be made
solely by the CLI operator.

## Required authorization record

Before copying any image to the calibration host, record outside the repository:

- an opaque run reference that contains no user, case, or file identity;
- the exact green backend commit SHA;
- the non-production environment identifier;
- the approved purpose and bounded corpus categories;
- corpus provenance and the authorization basis;
- corpus owner, operator, reviewer, policy owner, deletion verifier, and incident
  owner;
- approved provider accounts and region without credential values;
- start, retention-expiry, and secure-deletion dates;
- approved report recipients and storage location;
- the explicit statement that the run cannot activate product behavior or prove
  production readiness.

Do not put case IDs, image names, paths, hashes, OCR text, provider payloads,
credentials, user identity, or free-form media descriptions in this record.

## Isolated host and directory boundary

Use a dedicated non-production host or isolated workspace with:

- access limited to the approved operators;
- full-disk or volume encryption;
- no public file serving;
- no automatic backup, indexing, thumbnailing, media library import, telemetry,
  or cloud sync for the corpus and output directories;
- shell history and process monitoring configured not to capture credential
  values or image paths beyond the local operator session;
- sufficient private disk space for the corpus and two reports;
- a trusted exact-green backend checkout with no uncommitted source changes.

Use three separate existing directories under one approved run workspace:

```text
<run-workspace>/corpus/
<run-workspace>/reports/
<run-workspace>/evidence/
```

The manifest path supplied to the CLI is relative to `corpus/`. Image paths in
the manifest are also relative to that canonical root. Report paths are explicit
files inside the existing private `reports/` directory.

Do not use symbolic links, network-mounted public shares, removable media without
approved encryption, production application directories, or directories scanned
by another service.

## Corpus authorization checklist

The corpus owner must confirm all items before execution:

- every image has an approved purpose and documented provenance;
- no image was scraped, taken from production storage, copied from a user account,
  or retained from an unrelated support or moderation incident without explicit
  authorization;
- inclusion of minors or possible minors, sexual content, violence, hate symbols,
  self-harm, personal data, or other sensitive material is specifically approved
  and minimized;
- duplicate or near-duplicate images are included only when required by the
  approved test design;
- case identifiers are opaque and do not encode identity, source, diagnosis,
  location, account, or filename;
- the manifest contains no notes or free-form descriptions;
- only JPEG inputs within the existing asset and provider limits are present;
- the corpus size and retention window are the minimum necessary;
- access is restricted to the named roles;
- the deletion date and verifier are assigned before the first copy is made.

Failure of any item stops the run. Do not “temporarily” include an unauthorized
image for later review.

## Fail-closed preflight

Perform preflight without opening image contents in logs or terminal output.

1. Verify the checkout and exact commit:

   ```bash
   git status --short
   git rev-parse HEAD
   ```

   The working tree must be clean and `HEAD` must match the authorized exact
   green backend SHA.

2. Install locked dependencies and build:

   ```bash
   npm ci
   npm run build
   ```

3. Confirm the environment is non-production and that the existing strict
   configuration loader accepts it. Do not print the environment or secret
   values. The CLI itself returns `unavailable` when required classifier or OCR
   runtime configuration is absent or unsafe.

4. Confirm the corpus root and report parent directories already exist, are
   canonical private directories, and are not symbolic links.

5. Confirm the manifest is a safe relative `.json` path inside the corpus root.
   Do not pass an absolute manifest path.

6. Confirm each planned output file does not already exist. The CLI uses
   exclusive no-overwrite creation and must not be preceded by `rm -f` against
   an unknown path.

7. Confirm JSON and CSV output paths are distinct and their parent directories
   have private ownership and permissions.

8. Confirm sufficient disk space exists. Do not record corpus filenames or image
   sizes in shared monitoring.

9. Confirm no worker or product capability change is part of the run. The CLI
   opens no database and does not require worker scheduling.

10. Confirm the operator has a defined interruption, cleanup, and incident path
    before starting.

Any uncertainty in environment, provider readiness, filesystem containment,
output ownership, corpus authorization, or retention stops the run.

## Exact non-production invocation shape

Use shell variables locally so shared logs and tickets do not contain absolute
paths. Values below are placeholders, not authorized paths:

```bash
CORPUS_ROOT="<approved-absolute-corpus-root>"
MANIFEST_PATH="<approved-relative-manifest.json>"
JSON_OUTPUT="<approved-absolute-report.json>"
CSV_OUTPUT="<approved-absolute-report.csv>"

npm run social:media-calibration -- \
  --corpus-root "$CORPUS_ROOT" \
  --manifest "$MANIFEST_PATH" \
  --json-output "$JSON_OUTPUT" \
  --csv-output "$CSV_OUTPUT"
```

CSV output is optional. To produce JSON only, omit both `--csv-output` and its
value.

Do not add unrecognized flags, provider selectors, credential arguments, case
filters, image paths, thresholds, model identifiers, user identifiers, or output
overwrite flags. Provider selection and bounded attempt/timeout settings come
only from the existing strict backend environment contract.

The command processes cases sequentially. Classifier and OCR operations for one
case may run concurrently through their existing bounded provider runners.

## Process result and exit codes

The CLI writes one versioned aggregate process result to stdout on success or
stderr on failure. It contains only:

- schema version;
- outcome;
- case count;
- processed count;
- undetermined count;
- mismatched count.

Exit codes:

| Code | Outcome             | Operator action                                                                            |
| ---- | ------------------- | ------------------------------------------------------------------------------------------ |
| `0`  | `completed`         | Preserve private reports for authorized aggregate review.                                  |
| `2`  | `invalid_arguments` | Correct only the invocation shape; do not weaken path validation.                          |
| `3`  | `unavailable`       | Stop. Revalidate approved non-production configuration without printing secrets.           |
| `4`  | `failed`            | Stop. Preserve only bounded process evidence; investigate without exposing paths or media. |
| `5`  | `interrupted`       | Treat reports as absent or incomplete; verify cleanup before any authorized retry.         |

Never paste raw stderr, shell traces, environment dumps, corpus listings, or
provider responses into tickets or chat. Record the bounded outcome and exit
code instead.

## Interruption and retry

`SIGINT` or `SIGTERM` is observed before the next case. An in-flight bounded
provider operation is allowed to settle because the provider interfaces do not
accept caller cancellation.

After interruption or failure:

1. wait for the process to exit;
2. confirm no calibration process remains;
3. confirm partial output files were removed by the exclusive output boundary;
4. do not edit the manifest, reports, or corpus in place to force continuation;
5. identify the bounded failure category without exposing private values;
6. obtain renewed authorization when the retry would occur outside the original
   approved window or after a corpus/configuration change;
7. start a new complete run with new output filenames.

Do not wrap the command in an automatic retry loop. Provider runners already own
bounded attempts, and repeated full runs may increase cost, exposure, and
retention without review.

## Aggregate result review

Reviewers may use only the aggregate JSON/CSV reports unless separate access to
source media is explicitly authorized.

Review must cover:

- total and category case counts;
- processed and undetermined counts;
- actual and expected allow/review/reject counts;
- mismatched counts;
- false-positive and false-negative counts under the documented harness
  definitions;
- bounded input, classifier, OCR, and text-moderation failure counts;
- whether corpus composition is sufficiently representative for the approved
  question;
- whether provider quota, latency, or transient failure evidence is missing.

The report intentionally contains no case-level drill-down. A mismatch must not
be traced back to an individual image by adding identifiers to the report or
operator logs. Any separately authorized case-level investigation requires a
new bounded procedure and access decision.

## Threshold and production-decision boundary

Synthetic tests prove deterministic source behavior only. They do not measure
provider quality, fitness-specific false-positive rates, or production latency.

A representative run still does not automatically authorize a threshold or
policy change. Any proposal must be separately reviewed by the policy owner and
must state:

- the authorized corpus limitations;
- aggregate sample sizes per category;
- uncertainty and missing evidence;
- provider/model versions available through approved bounded evidence;
- false-positive, false-negative, undetermined, timeout, and failure tradeoffs;
- the required follow-up validation;
- a rollback and emergency-disable plan.

Do not change classifier confidence, OCR confidence, moderation policy versions,
product flags, worker schedules, or public uploads in the calibration run or its
report-review session.

## Private report handling

Report files are created with mode `0600`, no overwrite, deterministic content,
and no timestamps. Keep them in the approved private report directory.

- do not email, paste, attach to public issues, or upload to general-purpose
  analytics tools;
- do not add case-level annotations, filenames, paths, hashes, screenshots, OCR
  text, or free-form media descriptions;
- grant access only to approved reviewers;
- retain reports only through the authorized review window;
- treat copied or transformed reports as additional retained artifacts subject
  to the same deletion date;
- do not infer user identity or source from aggregate counts.

## Retention and secure deletion

At the end of the approved window, or immediately after authorization is
withdrawn:

1. stop all calibration processes;
2. revoke workspace access not needed for deletion verification;
3. delete the corpus, manifest, reports, temporary files, and unauthorized
   copies from the isolated workspace;
4. remove any approved encrypted transfer artifact;
5. address snapshots or backups according to the approved storage policy;
6. verify the run workspace no longer contains calibration files;
7. record only the opaque run reference, exact backend SHA, deletion completion
   time, verifier, and bounded result of the verification.

Do not retain image names, paths, hashes, case IDs, OCR text, provider payloads,
or report contents as deletion evidence. Ordinary filesystem deletion may not
constitute cryptographic erasure on every storage medium; the authorization
must select an appropriate encrypted-volume or media-destruction method before
collection.

## Accidental or unauthorized media incident

If an image lacks authorization, contains unexpected identity or personal data,
or appears outside the approved corpus boundary:

1. interrupt the run;
2. restrict access to the workspace;
3. do not copy, preview broadly, classify manually, or paste the content into an
   incident system;
4. notify the named incident owner using the opaque run reference and a bounded
   incident category;
5. preserve only what the approved incident procedure requires;
6. remove the unauthorized material and derived artifacts when authorized;
7. require corpus-owner reapproval before any new run;
8. do not weaken path, manifest, output, or privacy controls to continue.

The application moderation review, appeal, legal-hold, evidence, retention, and
audit contracts do not apply automatically to this separate authorized local
corpus. The corpus authorization must define its own lawful incident and hold
procedure without modifying production database state.

## Privacy-safe operational evidence

An acceptable run record contains only:

- opaque run reference;
- exact green backend SHA;
- non-production environment identifier;
- start and completion/interruption time;
- bounded process outcome and exit code;
- aggregate case, processed, undetermined, and mismatched counts;
- report-review completion status;
- deletion deadline and deletion-verification status;
- references to separate approved authorization and incident records.

It must not contain case IDs, corpus roots or paths, image names, bytes or hashes,
OCR plaintext, provider payloads/messages/names/model identifiers, endpoints,
credential names or values, user identity, private workout data, free-form media
descriptions, shell traces, or exception details.

## Source-completion boundary

This runbook completes the autonomous P4 source-preparation boundary together
with the calibration core and CLI. It does not complete calibration itself.

The following remain external and require explicit authorization:

- corpus collection and transfer;
- provider credentials and account verification;
- real provider calls;
- representative non-production execution;
- quota and latency evidence;
- aggregate result review;
- threshold or policy proposals;
- deployment, worker scheduling, product flags, public uploads, and production
  activation;
- any statement that moderation is calibrated or production-ready.
