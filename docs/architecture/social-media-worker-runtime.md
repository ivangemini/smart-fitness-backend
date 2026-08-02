# Social Media Worker Runtime

## Status

Provider and Release Readiness Phase P2 is source-complete.

The repository now contains bounded process entrypoints, privacy-safe worker readiness, explicit retry and lease ownership, disabled-by-default process templates, and an operational runbook. Source completion does not start, schedule, deploy, or activate a worker.

No credential, provider account, bucket, CDN, DNS, migration execution outside CI, product flag, public media upload, or production environment was changed by P2.

## Supported source commands

Build before invoking any command:

```bash
npm run build
```

Privacy-safe readiness:

```bash
npm run social:media-worker-readiness
```

Managed-media cleanup:

```bash
npm run social:media-cleanup-worker -- --mode once --batch-size 25
```

Derivative delivery processing and expired-claim recovery:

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

Media moderation processing and expired-claim recovery:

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

Continuous source mode is available for processing entrypoints but is not scheduled by the repository. A bounded `--max-iterations` option is available only in continuous mode for controlled validation.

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

A shared per-operation helper invokes existing domain methods with a limit of exactly `1` and checks the abort signal before each next operation. The runtime batch size is therefore a maximum number of operations per iteration, not permission to continue through shutdown without observation.

## Cleanup invariants

The cleanup entrypoint invokes `SocialMediaCleanupService.cleanupTerminalBatch(1)` rather than reimplementing cleanup decisions.

The existing service and repositories remain authoritative for:

- oldest-due claims;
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

The delivery entrypoint invokes only:

- `processReadyBatch(1)` for approved moderation-master derivative processing;
- `recoverExpiredProcessing(1)` for expired delivery claims.

The existing worker and repository remain authoritative for:

- oldest-ready selection;
- ownership and exact state versions;
- unique processing tokens and lease expiry;
- private moderation-master integrity;
- strict named derivative generation;
- immutable content-hashed publication;
- stale-worker rejection;
- partial-publication cleanup;
- claim release after failure;
- expired-claim recovery;
- approval completion before private-origin cleanup.

## Moderation invariants

The moderation entrypoint invokes only:

- `processReadyBatch(1)` for validated quarantined media;
- `recoverExpiredProcessing(1)` for expired moderation claims.

The existing worker, repository, providers, and policy remain authoritative for:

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
- stale-worker rejection and failed-state recording;
- expired-claim recovery;
- manual-review routing and non-public pending or rejected states.

The worker uses the stricter minimum of configured classifier and OCR attempt and timeout budgets so neither provider exceeds its configured limit.

## Upload-expiry invariants

The upload-expiry entrypoint composes `SocialMediaUploadService` with uploads explicitly disabled and invokes only `expireStaleUploads(1)`.

The existing service and repository remain authoritative for:

- selecting only expired `upload_pending` rows;
- oldest-deadline ordering with stable asset-ID tie breaking;
- exact expected state-version compare-and-set;
- private quarantine-object deletion before terminal transition;
- leaving the row pending when deletion fails so a later run can retry safely;
- transitioning successful expiry to `failed` with reason `upload_expired`;
- immediate retention eligibility after terminal expiry;
- keeping every expired upload non-public.

This operation adds no second claim or lease. Duplicate processes rely on idempotent private deletion and the existing exact state-version transition; at most one process can commit the terminal state.

## Shutdown

Direct worker CLIs install `SIGINT` and `SIGTERM` handlers backed by an `AbortController`.

- no new iteration starts after abort is observed;
- no new operation starts after abort is observed between operations;
- an in-flight operation settles through its existing completion, release, failure, or cleanup path;
- idle polling is abortable;
- resources close in `finally`;
- graceful signal stop uses the same bounded aggregate summary contract.

## Readiness manifest

`social:media-worker-readiness` loads strict configuration and builds provider readiness through the composition root. It does not open the database or call a provider.

The strict versioned manifest contains one entry for:

- cleanup;
- delivery processing;
- delivery recovery;
- moderation processing;
- moderation recovery;
- upload expiry.

Each entry contains only:

- `configured` and `ready` booleans;
- bounded readiness state;
- activation-required marker;
- retry owner;
- process failure action;
- minimum external restart backoff;
- lease mode;
- heartbeat decision.

It does not contain provider names, endpoints, buckets, regions, credentials, user IDs, asset IDs, object keys, signed URLs, OCR text, media bytes, or raw errors.

Readiness does not mean the process is running and does not enable the product capability. Worker activation and product enablement remain separate explicit operational actions.

Dependency mapping:

- cleanup: private object storage and immutable delivery;
- delivery processing and recovery: private object storage and immutable delivery;
- moderation processing and recovery: private object storage, classifier, and OCR;
- upload expiry: private object storage only.

## Retry ownership and backoff

The process runtime does not retry a thrown task inside the same iteration.

- moderation provider attempts remain owned by the existing provider runner;
- cleanup replay remains owned by persisted cleanup claims;
- delivery replay remains owned by claim release, recovery, and stale-result handling;
- expired processing recovery remains owned by exact recovery CAS;
- upload expiry replay remains owned by idempotent deletion and exact state-version CAS;
- unexpected process, database, repository, or provider failure exits with a bounded code.

Continuous systemd examples use `Restart=on-failure`, a minimum 30-second restart delay, and a bounded start limit. One-shot timers wait for their next scheduled run and include jitter. Docker Compose examples use `restart: "no"` and are manual validation templates only.

No in-process retry loop surrounds provider calls or domain services. This avoids multiplying provider attempts and extending leases unpredictably.

## Lease and heartbeat decision

Cleanup, delivery processing, and moderation processing retain their existing bounded leases. Delivery and moderation recovery use exact expired-state transitions without a new process lease. Upload expiry uses no process lease.

P2 adds no heartbeat because:

- provider attempts and timeouts are bounded;
- normalization and media sizes are bounded;
- one operation is processed at a time;
- current leases are bounded from 30 seconds to 15 minutes and default to 5 minutes;
- stale results cannot commit after state-version or token changes.

Reopen this decision only with measured authorized staging evidence that a valid operation can exceed its existing lease budget. A future heartbeat must remain token-bound, state-version-bound, bounded, and unable to extend stale work indefinitely.

## Process templates

Source-only templates are stored under:

- `deploy/systemd/*.example`;
- `deploy/docker-compose.workers.yml.example`.

Systemd service examples require `/etc/smart-fitness/workers.enabled`. Timer and service installation plus enablement remain explicit operator actions. No secret value is embedded in the repository.

The Compose example uses:

- a placeholder image;
- the profile `workers-manual`;
- `restart: "no"`;
- read-only containers;
- no published ports;
- no-new-privileges;
- an external environment file.

The templates are covered by deterministic source tests. Tests verify gating, bounded restart policy, timer persistence and jitter, manual Compose activation, command coverage, and absence of inline credentials or identifier-bearing CLI flags.

## Operational runbook

`docs/operations/social-media-workers.md` documents:

- activation prerequisites;
- process dependency and retry ownership;
- readiness evaluation;
- startup order;
- duplicate-process behavior;
- crash recovery;
- systemd and Compose use;
- emergency disable;
- rollback;
- privacy-safe logging and evidence.

The runbook forbids manual state-version, token, claim, legal-hold, audit, or media-object repair.

## Output and exit codes

Successful worker output is one compact JSON object containing only worker and schema identifiers, operation where applicable, mode, stop reason, aggregate counts, and duration.

Worker exit codes:

- `0`: completed or gracefully stopped;
- `64`: invalid or ambiguous CLI arguments;
- `69`: required configuration or provider readiness is unavailable;
- `70`: runtime, database, repository, service, or unexpected failure.

Readiness exit codes:

- `0`: manifest generated;
- `64`: arguments were supplied;
- `69`: strict configuration is invalid.

Failure output contains only schema or worker identifiers, failed status where applicable, and a bounded failure code.

## P2 source completion and external work

P2 is source-complete when this boundary passes full Backend CI and is merged at an exact green SHA.

Still outside source completion and prohibited without explicit authorization:

- provider credentials or accounts;
- storage, CDN, DNS, or sender-domain configuration;
- real provider calls;
- backend deployment or migration execution outside CI;
- installation or enablement of systemd units or timers;
- Docker worker startup;
- staging or production worker activation;
- public media upload enablement;
- production capability enablement;
- OTA, EAS, native build, or device installation.
