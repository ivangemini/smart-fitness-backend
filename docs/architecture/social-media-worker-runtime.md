# Social Media Worker Runtime

## Status

This document defines the first Provider and Release Readiness P2 worker-process boundary.

Source support does not start, schedule, deploy, or activate a worker. No systemd unit, timer, Docker Compose worker service, credential, provider account, bucket, CDN, DNS, migration execution, or production feature flag is changed by this boundary.

## First bounded worker

The first entrypoint is the managed-media cleanup worker:

```bash
npm run build
npm run social:media-cleanup-worker -- --mode once --batch-size 25
```

Continuous source mode is available but is not scheduled by the repository:

```bash
npm run social:media-cleanup-worker -- \
  --mode continuous \
  --batch-size 25 \
  --poll-interval-ms 5000
```

A bounded `--max-iterations` option is available only in continuous mode for controlled smoke and process-manager validation.

## Existing domain invariants

The process invokes `SocialMediaCleanupService.cleanupTerminalBatch` rather than reimplementing cleanup decisions.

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
- bounded batch size;
- idempotent storage and delivery deletion.

The runtime does not accept asset IDs, owner IDs, object keys, state versions, claim tokens, or cleanup targets as command-line input.

## Modes

### One-shot

`--mode once` performs one bounded service batch and exits.

- default batch size: `25`;
- minimum batch size: `1`;
- maximum batch size: `100`;
- polling and maximum-iteration flags are rejected because they have no one-shot meaning.

### Continuous

`--mode continuous` repeats bounded batches.

- a non-empty batch is followed immediately by the next bounded batch;
- an empty batch waits for the configured poll interval;
- poll interval range: `250` to `60000` milliseconds;
- optional maximum iterations range: `1` to `1000000`;
- no unbounded in-memory queue is created;
- each service batch retains the existing serial claim semantics.

## Shutdown

The direct CLI installs `SIGINT` and `SIGTERM` handlers backed by an `AbortController`.

- no new batch starts after abort is observed;
- an in-flight database/service batch is allowed to settle so its existing claim completion or release logic runs;
- idle polling is abortable;
- resources are closed in `finally`;
- normal one-shot completion, bounded continuous completion, and graceful signal stop use deterministic aggregate summaries.

Lease heartbeat is not added by this slice. Existing cleanup operations use bounded short claims and one operation is processed at a time. Heartbeat support must be justified separately for a worker whose single operation can exceed the existing lease budget.

## Readiness

The cleanup entrypoint loads the normal strict backend configuration and composition root.

It fails closed before processing when either is unavailable:

- private object storage;
- immutable media delivery.

Credentials alone still do not enable managed-media product capabilities. Running or scheduling the worker in an environment remains an explicit operational activation step outside autonomous source work.

## Output and exit codes

Successful output is one compact JSON object containing only:

- worker and schema identifiers;
- mode;
- stop reason;
- aggregate iteration count;
- aggregate processed-operation count;
- aggregate idle-iteration count;
- total duration.

It never includes user IDs, asset IDs, object keys, signed URLs, media bytes, OCR text, provider payloads, credentials, claim tokens, legal-hold details, or raw errors.

Deterministic exit codes:

- `0`: completed or gracefully stopped;
- `64`: invalid or ambiguous CLI arguments;
- `69`: required configuration or provider readiness is unavailable;
- `70`: runtime, database, repository, service, or unexpected failure.

Failure output contains only the worker identifier, schema version, `failed` status, and bounded failure code.

## Remaining P2 work

This slice does not complete P2. Remaining work includes:

- moderation process and expired-claim recovery entrypoints;
- derivative-delivery process and expired-claim recovery entrypoints;
- upload-expiry and retryable-failure entrypoints where supported by existing domain contracts;
- explicit failure classification and bounded backoff where retry is safe;
- process readiness and aggregate status across all worker types;
- systemd unit/timer and Docker Compose templates;
- documented duplicate-process, crash-recovery, emergency-disable, and rollout procedures;
- environment activation only after explicit authorization.
