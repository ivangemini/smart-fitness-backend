# Latest Handoff

Updated: 2026-08-15

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The **canonical detailed backend baseline** is [`../project-context.md`](../project-context.md). This handoff intentionally contains only the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- runtime/source merge: `37cd865ef94bfc9b2eef4c554ba83e3179726541` (#240);
- open backend runtime/source PRs at this checkpoint: none.

The stale “next durable outbox worker” handoff is closed. That work and its immediate follow-ups are already merged:

- #237 — durable outbox/worker;
- #238 — Story interaction enqueue/source-removal cancellation;
- #239 — active-session expiry semantics;
- #240 — Story preference opt-out convergence and race hardening.

Do not recreate those packages. See [`../project-context.md`](../project-context.md) for their canonical behavior and invariants.

## Invariants to preserve

- durable push jobs do not copy raw reusable provider credentials into ordinary outbox payloads;
- stale worker claims cannot finalize terminalized/reassigned jobs;
- delayed invalid-token feedback cannot invalidate a newer rotated credential;
- expired non-revoked sessions are omitted from the active session/device list without narrowing broader revoke cleanup;
- Story enqueue remains fail closed without explicit delivery-provider availability;
- Story opt-out terminalizes only matching pending/retryable/claimed Story interaction jobs;
- database cancellation cannot retract an external provider send that already started;
- local/mobile logout security must not be weakened by retaining reusable credentials for deferred cleanup.

## Next work

No broad backend source package should be opened merely to keep Phase 14 moving.

Next meaningful work requires either an explicit gate or a reproduced defect:

1. APNs/FCM provider adapters/configured-environment evidence;
2. provider credentials and production worker scheduling;
3. offline logout/reconnect server convergence coordinated with native token lifecycle;
4. production Labs storage/OCR/model/deployment evidence;
5. Stories deployed/device evidence;
6. bounded defect repair or documentation/reference drift repair.

Before starting any source work, re-check current `main`, open PRs, `AGENTS.md`, [`../project-context.md`](../project-context.md), mobile `docs/implementation-plan.md` and the relevant focused QA/architecture document.

## Closed activation boundaries

Without direct authorization, do not deploy backend code, execute production migrations, schedule/activate production workers, activate APNs/FCM/provider credentials, access/mutate production data, perform destructive production cleanup, change DNS, publish OTA/EAS or perform native build/install/release actions.
