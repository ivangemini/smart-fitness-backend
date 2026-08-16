# Smart Fitness Backend Current Status

Updated: 2026-08-16

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest runtime/source merge before this branch: `c7108f3fb98818cdb726c28a4e235ef642b7902d` (#245);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

Recent Phase 14 push source now includes:

- #237 — durable PostgreSQL push outbox + provider-neutral delivery worker;
- #238 — Story reply/like/reaction enqueue + source-removal cancellation;
- #239 — expired sessions excluded from active-session/device listing;
- #240 — Story push-preference opt-out cancellation + enqueue/opt-out serialization;
- #244 — seven-day authenticated registration eligibility lease bounding stale offline-logout eligibility;
- #242 — concrete APNs HTTP/2 and FCM HTTP v1 transports;
- #245 — fail-closed provider composition requiring an explicit master switch, provider switch and complete credentials.

## Current state

- **Push source:** durable worker, Story enqueue/cancellation, bounded registration lease and concrete APNs/FCM transports are implemented. Provider configuration remains disabled by default.
- **Push manual process boundary:** this branch adds an explicit one-shot `push:delivery-worker` command and disabled placeholder-only APNs/FCM templates. It does not modify `start:production`, schedule a worker, add credentials or execute a provider call.
- **Labs:** provider-neutral source composition remains complete through confirmed-result interpretation; provider/native/deployment evidence remains gated.
- **Stories:** S10 source remains merged; remaining work is runtime/deployment/device evidence or bounded reproduced defects.

## Push worker safety boundary

The manual delivery command is intended for future explicitly authorized configured-provider evidence only. It must fail `not_ready` when provider composition is disabled or empty rather than creating a worker with an empty transport map. Output is aggregate-only and must not contain device tokens, provider credentials, user IDs, Story IDs, notification content or raw provider responses.

Production startup still starts the API only. No production push process, timer, cron, supervisor entry or container service is added by this branch.

## Active gates

Do not infer runtime readiness from source CI alone. Still separately gated:

- configured non-production APNs/FCM runtime evidence;
- provider credentials and production worker scheduling;
- physical-device notification permission/token/background/terminated-app evidence;
- second-device/account isolation evidence;
- offline logout/reconnect runtime evidence against the merged seven-day registration lease;
- production Labs providers/native picker runtime;
- backend deployment and production migration execution;
- production data access or destructive cleanup.

## Current continuation rule

Until an activation gate is explicitly opened, continue only bounded source preparation, documentation synchronization, read-only audits, evidence tooling and fixes for reproduced defects. Do not duplicate the durable outbox, provider transports or registration lease.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- push worker runbook: [`docs/operations/push-delivery-worker.md`](operations/push-delivery-worker.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md);
- cross-repository forward roadmap: mobile `docs/implementation-plan.md`.

## Closed activation boundaries

Without direct authorization, do not deploy backend code, execute production migrations, schedule/activate production push workers, configure/rotate APNs/FCM credentials, access/mutate production data, perform destructive production cleanup, change DNS, publish OTA/EAS or perform native build/install/release actions.
