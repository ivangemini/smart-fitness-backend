# Smart Fitness Backend Current Status

Updated: 2026-08-15

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The **canonical detailed backend baseline** is [`docs/project-context.md`](project-context.md). This file intentionally records only the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest runtime/source merge: `37cd865ef94bfc9b2eef4c554ba83e3179726541` (#240);
- open backend runtime/source PRs at this checkpoint: none;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

Changes after the former #234 documentation checkpoint are now merged:

- #237 — durable PostgreSQL push outbox + provider-neutral delivery worker;
- #238 — Story reply/like/reaction enqueue + source-removal cancellation;
- #239 — expired sessions excluded from active-session/device listing;
- #240 — Story push-preference opt-out cancellation + enqueue/opt-out serialization.

Full invariants and source behavior are documented once in [`docs/project-context.md`](project-context.md).

## Current state

- **Push:** provider-neutral durable source path is complete through Story enqueue/source-removal/opt-out hardening. Real APNs/FCM/native/runtime activation is not enabled.
- **Labs:** provider-neutral source composition is complete through confirmed-result interpretation; provider/native/deployment evidence remains gated.
- **Stories:** S10 source is merged; remaining work is runtime/deployment/device evidence or bounded reproduced defects.
- **Sync/Coach:** current source contracts remain established; no new broad refactor package is implied by this checkpoint.

## Active gates

Do not infer readiness from source CI alone. Still separately gated:

- backend deployment and production migration execution;
- APNs/FCM adapters, credentials and worker scheduling;
- native push permission/token lifecycle;
- offline logout/reconnect push-authority convergence;
- production Labs providers/native picker runtime;
- physical-device/second-account evidence;
- production data access or destructive cleanup.

## Current continuation rule

There is no remaining large independent provider-neutral backend package that should be started automatically from this checkpoint.

Until an activation gate is explicitly opened, continue only:

- canonical documentation/reference synchronization;
- read-only audits and QA/evidence preparation;
- bounded fixes for reproduced defects;
- test hardening that does not activate a provider/runtime gate.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- data model: [`docs/data-model.md`](data-model.md);
- latest continuation checkpoint: [`docs/handoffs/latest.md`](handoffs/latest.md);
- cross-repository forward roadmap: mobile `docs/implementation-plan.md`.
