# Push Delivery Rollout and Rollback

## Scope

This runbook defines the ordered evidence and activation boundary for P14 push delivery. Repository source prepares the contracts; environment-specific deployment, secret-store, provider-account and physical-device actions remain external to the repository.

Do not infer configured-provider, deployed-backend or physical-device success from source CI.

## Non-negotiable invariants

- Rehearse in `staging` before `production` using separate provider credentials and infrastructure.
- Record exact green backend/mobile SHAs and exact rollback SHAs before mutation.
- Keep `PUSH_DELIVERY_ENABLED=false` through initial migration and backend deployment.
- Provider credential material stays in the approved external secret store and must never appear in repository evidence.
- `npm run push:delivery-readiness` is read-only: it does not open the database or call APNs/FCM.
- `npm run push:delivery-worker -- --batch-size 25` is bounded and one-shot. Scheduling is an explicit operational action.
- Local logout remains credential-destructive; do not retain access/refresh credentials for deferred cleanup.
- Registration freshness expiry bounds stale server eligibility when an offline device cannot perform remote cleanup.
- Rollback disables product exposure and scheduling before any code rollback. Durable jobs and audit state are preserved.
- Destructive down migrations, queue deletion and credential-state clearing are not routine rollback mechanisms.

## 1. Immutable release preflight

Before touching an environment:

1. Select exactly `staging` or `production`.
2. Record the change ID, exact green backend/mobile SHAs and exact rollback SHAs.
3. Confirm the rollback backend remains schema-compatible with the intended post-migration schema.
4. Record the migration inventory and external database backup/restore evidence.
5. Name rollout owner, rollback owner and active observer.
6. Confirm provider credentials exist only in the approved secret store.
7. Confirm push master delivery and production scheduling are disabled.
8. Copy `deploy/operations/push-delivery-rollout.template.json` into the external change record; do not commit the filled copy.

Abort when any target, SHA, credential source, owner or rollback boundary is inferred rather than explicit.

## 2. Provider configuration preflight

Build the selected backend SHA and run:

```text
npm run push:delivery-readiness
```

The command emits only a bounded manifest containing provider selection, credential-field presence, configuration validity, selected-provider count, registration lease, provider-configuration readiness and final delivery readiness. It never emits provider identifiers, private keys, service-account email addresses or other credential values.

A safe preactivation state is:

- one or more intended providers selected;
- selected provider configuration valid;
- `providerConfigurationReady=true`;
- `readyToDeliver=false` because `PUSH_DELIVERY_ENABLED=false`.

Do not enable delivery merely to make readiness pass. Missing or malformed selected-provider configuration is a stop gate.

## 3. Migration and backend deployment

In staging first:

1. Execute the reviewed migrations once through the environment-specific deployment tooling.
2. Verify migration inventory, schema checks and idempotent re-execution.
3. Deploy the exact selected backend SHA with `PUSH_DELIVERY_ENABLED=false`.
4. Verify `/health` and existing auth/sync/social paths.
5. Run push readiness again against the deployed environment.
6. Confirm no push worker schedule is active.

The repository intentionally does not define SSH, secret-store, database-target or deployment commands. Use the environment's approved tooling rather than inventing ad hoc production commands.

## 4. Controlled provider activation

After staging preflight is accepted:

1. Confirm the intended APNs/FCM provider switches and complete credentials are present.
2. Enable the push master switch for the explicit target environment.
3. Re-run `push:delivery-readiness`; require `readyToDeliver=true`.
4. Keep continuous scheduling disabled.
5. Generate only approved synthetic/test notification work.
6. Run the one-shot worker with a bounded batch.
7. Record only aggregate/privacy-safe worker output and external provider evidence.

Exercise each applicable provider outcome:

- success;
- transient failure and bounded retry behavior;
- permanent/invalid-token handling;
- timeout;
- process restart/reclaim behavior;
- log/evidence redaction.

A provider request already accepted externally cannot be recalled by a later database cancellation; source cancellation governs jobs that have not crossed that boundary.

## 5. Physical-device evidence

Use an authorized native build matching the recorded mobile SHA/build identity. Verify on real devices:

1. permission remains user-initiated from Settings UX;
2. native APNs/FCM token acquisition and authenticated registration;
3. token rotation/re-registration;
4. foreground presentation;
5. background delivery;
6. terminated-app delivery and one-time response consumption;
7. authenticated allowlisted Story routing;
8. logged-out notification taps fail closed;
9. external title/body remain generic and privacy-minimized.

Do not record raw device tokens or provider payloads in repository artifacts.

## 6. Account/device and offline convergence evidence

Exercise at least these sequences:

- a second device for the same account;
- provider token handoff from account A/device A to account B/device B;
- offline logout followed by network restoration before application JavaScript runs;
- stale registration becoming ineligible after the configured freshness lease;
- authenticated foreground reconciliation renewing freshness;
- signed-out foreground runtime not renewing registration freshness.

The expected security property is bounded stale server eligibility without retaining reusable authentication credentials after logout.

## 7. Scheduling

Only after provider and device evidence is accepted may an environment-specific scheduler invoke the bounded worker repeatedly.

Requirements:

- explicit target environment;
- bounded batch size;
- no overlapping uncontrolled invocations;
- process-manager backoff rather than an in-process infinite retry loop;
- observable aggregate success/failure counts;
- emergency procedure to stop future invocations without deleting durable jobs.

The source templates provide Docker/systemd one-shot entrypoints but intentionally do not prescribe a production cadence.

## 8. Production rollout

Production repeats staging; it does not copy staging assumptions.

1. Reconfirm exact production target, SHAs, rollback refs, owners and backup evidence.
2. Re-run production credential readiness with master delivery disabled.
3. Apply reviewed migrations and deploy the exact backend SHA with delivery disabled.
4. Verify health and readiness.
5. Enable the intended provider switches/master switch.
6. Perform bounded production verification without exposing user content or credentials.
7. Enable the approved scheduler only after provider verification.
8. Collect real-device evidence against the production build/channel when required.
9. Observe error, invalid-token, timeout and queue metrics through the rollback window.

## 9. Rollback

On provider authentication failure, privacy leakage, health/auth regression, uncontrolled retry/backlog, device-routing defect or unexplained elevated failure rate:

1. Disable `PUSH_DELIVERY_ENABLED` for the explicit target.
2. Disable provider switches when isolation is required.
3. Stop future worker scheduling.
4. Preserve durable jobs, registration history and privacy-safe evidence.
5. Verify health and that readiness reports delivery disabled.
6. Roll back backend code only when the recorded rollback SHA is compatible with the current schema.
7. Rotate/revoke provider credentials only when compromise or provider misuse requires it.

Do not mass-delete push jobs, registrations or audit evidence to make rollback appear clean. Do not perform destructive schema rollback automatically.

## Completion criteria

P14 push runtime evidence is complete only when the external change record shows accepted evidence for the applicable provider matrix, device behavior, account/device isolation, offline convergence, privacy/redaction and rollback path. Source CI or a green readiness manifest alone is not sufficient.
