# Latest Handoff

Updated: 2026-08-16

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest runtime/source merge before this branch: `c7108f3fb98818cdb726c28a4e235ef642b7902d` (#245).

Merged P14-A backend source includes:

- #237 — durable push outbox/worker;
- #238/#240 — Story enqueue/source-removal/preference cancellation and race hardening;
- #244 — seven-day registration eligibility lease bounding stale offline-logout eligibility;
- #242 — concrete APNs HTTP/2 and FCM HTTP v1 transports;
- #245 — fail-closed provider configuration/composition.

This branch adds only the missing manual execution boundary for future configured-provider evidence:

- one-shot `push:delivery-worker` command;
- bounded batch size;
- aggregate-only output;
- refusal to run without configured transports;
- disabled placeholder-only APNs/FCM environment templates;
- no production startup or scheduling change.

## Invariants to preserve

- durable push jobs do not copy raw reusable provider credentials into ordinary outbox payloads;
- stale worker claims cannot finalize terminalized/reassigned jobs;
- delayed invalid-token feedback cannot invalidate a newer rotated credential;
- registration eligibility expires after the merged seven-day lease unless renewed by an authenticated upsert;
- local/mobile logout security must not be weakened by retaining reusable credentials for deferred cleanup;
- Story enqueue remains fail closed without explicit delivery-provider availability;
- Story opt-out terminalizes only matching pending/retryable/claimed Story interaction jobs;
- database cancellation cannot retract an external provider send that already started;
- the manual push worker must not start with an empty provider transport map;
- worker output must remain privacy-safe and aggregate-only;
- `start:production` must not begin scheduling push delivery implicitly.

## Next work

After this source boundary passes CI, remaining push work is evidence/rollout rather than another provider implementation:

1. configured non-production APNs/FCM evidence through the one-shot worker;
2. physical-device mobile permission/token/background/terminated-app evidence;
3. second-device/account isolation evidence;
4. offline logout/reconnect runtime evidence against the seven-day lease and mobile foreground reconciliation;
5. production provider credentials and worker scheduling only as separately authorized rollout actions.

Before new source work, re-check current `main`, open PRs, `AGENTS.md`, [`../project-context.md`](../project-context.md), mobile `docs/implementation-plan.md` and the relevant focused QA/architecture document.

## Closed activation boundaries

Without direct authorization, do not deploy backend code, execute production migrations, schedule/activate production workers, activate APNs/FCM/provider credentials, access/mutate production data, perform destructive production cleanup, change DNS, publish OTA/EAS or perform native build/install/release actions.
