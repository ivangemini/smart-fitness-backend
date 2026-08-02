# Social Media Worker Runtime

## Status

This document defines the current Provider and Release Readiness P2 worker-process boundary.

Source support does not start, schedule, deploy, or activate a worker. No systemd unit, timer, Docker Compose worker service, credential, provider account, bucket, CDN, DNS, migration execution, or production feature flag is changed by this boundary.

## Supported source entrypoints

Build before invoking a worker:

```bash
npm run build
```

Managed-media cleanup:

```bash
npm run social:media-cleanup-worker -- --mode once --batch-size 25
```

Derivative delivery processing or expired-claim recovery:

```bash
npm run social:media-delivery-worker -- \
  --operation process \
  --mode once \
  --batch-size 25

npm run social:media-delivery-worker -- \
  --operation recover \
  --mode once \
  --batch-size 25
```

Media moderation processing or expired-claim recovery:

```bash
npm run social:media-moderation-worker -- \
  --operation process \
  --mode once \
  --batch-size 25

npm run social:media-moderation-worker -- \
  --operation recover \
  --mode once \
  --batch-size 25
```

Stale private-upload expiry:

```bash
npm run social:media-upload-expiry-worker -- \
  --mode once \
  --batch-size 25
```

Continuous source mode is available but is not scheduled by the repository:

```bash
npm run social:media-upload-expiry-worker -- \
  --mode continuous \
  --batch-size 25 \
  --poll-interval-ms 5000
```

A bounded `--max-iterations` option is available only in continuous mode for controlled smoke and process-manager validation.

## Shared runtime contract

The process runtime provides:

- one-shot and continuous modes;
- batch size range `1` to `100`;
- poll interval range `250` to `60000` milliseconds;
- optional maximum iterations range `1` to `1000000`;
- immediate continuation after non-empty work;
- polling only after an idle iteration;
- abortable idle waits;
- processed-count validation;
- deterministic aggregate summaries;
- no unbounded in-memory queue.

A shared per-claim batch helper invokes existing service methods with a limit of exactly `1` and checks the abort signal before each next operation. The configured runtime batch size is therefore a maximum number of operations in one runtime iteration, not permission for a service to continue through shutdown without observation.

## Cleanup invariants

The cleanup entrypoint invokes `SocialMediaCleanupService.cleanupTerminalBatch(1)` through the per-claim helper rather than reimplementing cleanup decisions.

The existing service and repositories remain authoritative for:

- oldest-due operation claims;
- unique claim tokens and lease expiry;
- exact expected media state versions;
- legal-hold blocking;
- stale-state release;
- private-origin deletion before metadata completion;
- delivery-prefix deletion only after delivery started;
- sibling-operation dependency checks;
- metadata tombstone purge ordering;
- append-only cleanup events;
- idempotent storage and delivery deletion.

## Delivery invariants

The delivery entrypoint composes the existing `SocialMediaDeliveryWorker` and invokes only:

- `processReadyBatch(1)` for approved moderation-master derivative processing;
- `recoverExpiredProcessing(1)` for expired delivery claims.

The existing worker and repository remain authoritative for:

- oldest-ready selection;
- ownership and exact state versions;
- unique processing tokens and lease expiry;
- private moderation-master integrity checks;
- strict named derivative generation;
- immutable content-hashed publication;
- stale-worker rejection;
- partial-publication prefix cleanup;
- claim release after retryable failure;
- expired-claim recovery;
- approval completion before private-origin cleanup.

## Moderation invariants

The moderation entrypoint composes the existing `SocialMediaModerationWorker` and invokes only:

- `processReadyBatch(1)` for validated quarantined media;
- `recoverExpiredProcessing(1)` for expired moderation claims.

The existing worker, repository, and policy remain authoritative for:

- oldest-ready selection;
- ownership and exact state versions;
- unique processing tokens and lease expiry;
- authoritative private-source MIME, byte-length, and SHA-256 validation;
- bounded image normalization and metadata stripping;
- immutable private moderation-master storage;
- classifier and OCR provider attempt, timeout, parser, model, and latency metadata;
- OCR text moderation through the existing content-moderation orchestrator;
- deterministic fitness-aware allow, review, and reject policy;
- fail-closed provider failure mapping to review;
- stale-worker rejection;
- failed-state recording;
- expired-claim recovery;
- manual-review routing and non-public pending/rejected states.

The worker uses the stricter minimum of the configured classifier and OCR attempt and timeout budgets so neither provider exceeds its configured limit.

## Upload-expiry invariants

The upload-expiry entrypoint composes the existing `SocialMediaUploadService` with uploads explicitly disabled and invokes only `expireStaleUploads(1)`.

The existing service and repository remain authoritative for:

- selecting only `upload_pending` rows whose upload deadline has elapsed;
- oldest-deadline ordering with stable asset-ID tie breaking;
- exact expected state-version compare-and-set;
- private quarantine-object deletion before terminal metadata transition;
- leaving the row pending when private deletion fails so a later run can retry safely;
- transitioning successful expiry to `failed` with reason `upload_expired`;
- immediate retention eligibility after terminal expiry;
- keeping every expired upload non-public.

This operation does not create a second claim or lease contract. Duplicate processes rely on idempotent private deletion plus the existing exact state-version transition; at most one process can commit the terminal state.

The processes do not accept user IDs, asset IDs, object keys, processing tokens, state versions, prefixes, public URLs, OCR text, or provider payloads as command-line input.

## Modes

### One-shot

`--mode once` performs one bounded runtime iteration and exits.

- default batch size: `25`;
- minimum batch size: `1`;
- maximum batch size: `100`;
- polling and maximum-iteration flags are rejected because they have no one-shot meaning.

### Continuous

`--mode continuous` repeats bounded iterations.

- a non-empty iteration is followed immediately by the next iteration;
- an empty iteration waits for the configured poll interval;
- each operation remains serial inside its existing service boundary;
- duplicate processes continue to rely on existing claim tokens, leases, exact state versions, idempotent deletion, and stale-result handling as applicable.

## Shutdown

The direct CLIs install `SIGINT` and `SIGTERM` handlers backed by an `AbortController`.

- no new runtime iteration starts after abort is observed;
- no new operation starts after abort is observed between individual operations;
- an in-flight operation is allowed to settle so its existing completion, release, failure, or cleanup logic runs;
- idle polling is abortable;
- resources are closed in `finally`;
- normal completion, bounded continuous completion, and graceful signal stop use deterministic aggregate summaries.

Lease heartbeat is not added by this boundary. Existing cleanup, delivery, and moderation operations retain their current bounded leases. Upload expiry uses no worker lease and performs one bounded deletion-plus-CAS operation at a time. Heartbeat support must be justified separately when measured operation duration can exceed an existing lease budget.

## Readiness

Every entrypoint loads the normal strict backend configuration and composition root.

Cleanup and delivery fail closed before processing when private object storage or immutable media delivery is unavailable.

Moderation fails closed before processing when any required dependency is unavailable:

- private object storage;
- media classifier provider readiness;
- OCR provider readiness.

Upload expiry fails closed before processing when private object storage is unavailable. It does not require or enable the managed-media product flag, public uploads, classifier, OCR, or immutable delivery.

The content-moderation orchestrator remains responsible for OCR text policy. If text enforcement is enabled, its existing configured provider and fail-closed behavior apply. The worker does not add provider-specific payload parsing or bypass deterministic text policy.

Credentials alone still do not enable managed-media product capabilities. Running or scheduling a worker in an environment remains an explicit operational activation step outside autonomous source work.

## Output and exit codes

Successful output is one compact JSON object containing only:

- worker and schema identifiers;
- process operation where applicable;
- mode;
- stop reason;
- aggregate iteration count;
- aggregate processed-operation count;
- aggregate idle-iteration count;
- total duration.

It never includes user IDs, asset IDs, object keys, signed URLs, media bytes, OCR text, provider payloads, credentials, processing or claim tokens, legal-hold details, or raw errors.

Deterministic exit codes:

- `0`: completed or gracefully stopped;
- `64`: invalid or ambiguous CLI arguments;
- `69`: required configuration or provider readiness is unavailable;
- `70`: runtime, database, repository, service, or unexpected failure.

Failure output contains only the worker identifier, schema version, `failed` status, and bounded failure code.

## Remaining P2 work

This boundary does not complete P2. Remaining work includes:

- inventorying other retryable failures and adding entrypoints only where an explicit existing claim or idempotent service contract supports safe execution;
- explicit failure classification and bounded backoff where retry is safe;
- heartbeat only where measured operation duration requires it;
- process readiness and aggregate status across all worker types;
- systemd unit/timer and Docker Compose templates;
- documented duplicate-process, crash-recovery, emergency-disable, rollout, and rollback procedures;
- environment activation only after explicit authorization.
