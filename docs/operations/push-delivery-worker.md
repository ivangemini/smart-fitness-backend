# Push delivery worker

Updated: 2026-08-16

Status: source-only manual execution boundary for configured-provider evidence. This document does not authorize deployment, provider credentials, production scheduling, or real notification delivery.

## Command

After the backend is built, run one bounded delivery pass with:

```bash
npm run push:delivery-worker
```

Optional batch size:

```bash
npm run push:delivery-worker -- --batch-size 10
```

The batch size must be an integer from 1 through 100. The command is intentionally one-shot; it has no continuous mode and is not started by `start:production`.

## Readiness boundary

The command refuses to start when push provider composition is unavailable. In particular, the default templates keep:

```text
PUSH_DELIVERY_ENABLED=false
PUSH_APNS_ENABLED=false
PUSH_FCM_ENABLED=false
```

A configured run requires the master switch, at least one explicit provider switch, complete credentials for that provider, and the normal backend database/auth configuration. Provider credentials remain backend-only and must come from the approved secret store.

`PUSH_REGISTRATION_LEASE_MS` may optionally override the server registration freshness bound for an authorized environment or deterministic evidence run. It must be a positive integer in milliseconds. When omitted, the registration store retains its reviewed seven-day default. The same freshness check is evaluated by the delivery worker immediately before provider send via `getActiveForDevice()`, so a stale registration cannot become eligible merely because an outbox job already exists.

Do not retain access or refresh credentials after local logout merely to perform deferred push cleanup. Offline convergence is provided by the bounded server registration lease plus authenticated renewal, not by preserving reusable auth material.

Do not change the command to instantiate a worker with an empty provider map. A worker without the intended provider transport could claim durable jobs and terminalize them as provider-unavailable; fail before opening the database worker instead.

## Output

Successful output is one JSON object containing aggregate process fields only:

- schema version;
- worker name;
- candidates;
- claimed;
- finalized;
- stale.

Failure output contains only the fixed worker/schema identifiers plus `invalid_arguments`, `not_ready`, or `failed`. Do not add raw device tokens, APNs/FCM credentials, provider response bodies, notification content, user IDs, Story IDs, or stack traces to this CLI output.

## Configured-provider evidence

When an explicitly authorized non-production environment is available, use the manual one-shot command to collect bounded evidence for:

- provider success finalization;
- transient failure/retry behavior;
- invalid-token handling;
- timeout/unknown-result behavior;
- restart/lease recovery;
- stale registration exclusion;
- log/output redaction.

The mobile `docs/qa/push-runtime-evidence-matrix.md` remains the cross-repository stop/go checklist. Source CI for this command does not count as configured-provider evidence.

## Production boundary

Production scheduling is intentionally absent. `src/scripts/start-production.ts` continues to start the API only and does not invoke this worker. Adding a service, timer, cron entry, supervisor unit, container process, credential set, or production enable flag is a separate rollout action requiring direct authorization.
