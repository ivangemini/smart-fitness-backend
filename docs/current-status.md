# Smart Fitness Backend Current Status

Updated: 2026-08-17

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/operations baseline: `84dc828aacb1e030215447cc710c63aaa17c930c` (#257);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

## Current state

- **Push:** source/CI complete for the reviewed architecture; configured-provider/device/deployment evidence remains. A Hermes prerequisite probe confirms staging APNs/FCM provider material is not currently configured and delivery remains disabled.
- **Labs interpretation:** fail-closed model-backed interpretation composition is merged and disabled by default.
- **Labs processing:** fail-closed private-storage + Gemini extraction composition, privacy-safe readiness and the bounded one-shot worker are implemented.
- **Isolated staging:** the separate Hermes Compose topology has loopback-only backend ingress, a dedicated PostgreSQL volume/private network, separate egress and fail-closed providers.
- **Staging Labs evidence:** #257 merged `npm run staging:labs-evidence`, a credential-blind exact-readiness gate that can run one worker pass only after staging-only provider prerequisites are configured. It does not activate providers or create credentials.
- **Labs lifecycle:** extracted rows remain review drafts until explicit user confirmation.
- **Stories:** source-complete; runtime/device/deployment evidence only unless a defect is reproduced.

## Hermes staging runtime evidence

The authoritative `hermes-backend-ci-01` self-hosted runner bootstrapped and revalidated the isolated staging topology without using the production Compose project or production environment file.

Observed runtime invariants:

- Compose project: `smart-fitness-staging`;
- containers: `smart-fitness-staging-backend-1` and `smart-fitness-staging-postgres-1`;
- backend host ingress: `127.0.0.1:3100 -> 3000/tcp` only;
- PostgreSQL: container `5432/tcp` only, with no host port;
- dedicated staging volume/network topology remained in use;
- staging environment is stored separately under the self-hosted runner account with mode `0600`;
- loopback `/health` succeeded after startup;
- privacy-safe Labs readiness passed with `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false`;
- no Labs worker or scheduler was enabled;
- production Compose, production credentials and production user data were not used by the bootstrap flow.

## External prerequisite probes

Temporary evidence-only PR #258 ran a bounded Labs prerequisite-presence probe on the authoritative runner and was closed without merge after recording only privacy-safe booleans:

```text
env_file=true provider_fields=false activation_flags=false
```

Temporary evidence-only PR #260 then ran the equivalent Push prerequisite-presence probe and was also closed without merge after recording:

```text
env_file=true apns_fields=false fcm_fields=false provider_flags=false master_enabled=false
```

The probes printed no credential values, invoked no external provider or worker, mutated no staging state and touched no production surface. They establish that the remaining configured-provider Labs and Push evidence is blocked specifically on staging-only provider material rather than missing backend source/runtime plumbing.

The reusable `npm run staging:bootstrap` command remains the initial fail-closed operational entrypoint. Once staging-only storage/Gemini prerequisites exist and a synthetic fixture has been uploaded through the normal staging flow, `npm run staging:labs-evidence` is the bounded Labs evidence entrypoint. It requires exact `ready=true`, keeps interpretation disabled, invokes the worker once, and emits only aggregate state.

Detailed privacy-safe evidence: [`docs/evidence/phase14-external-boundaries.md`](evidence/phase14-external-boundaries.md).

Runbook: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md).

## Next runtime work

1. supply/configure a **staging-only** HTTPS S3-compatible private object-storage bucket/namespace and credentials;
2. supply/configure a **staging-only** Gemini credential/model;
3. enable Labs processing/provider flags only in the staging environment and recreate only the staging backend;
4. require `labs:processing-readiness` to return exact `ready=true` while interpretation remains disabled;
5. upload one synthetic Labs fixture through the normal staging flow;
6. run `npm run staging:labs-evidence` and retain privacy-safe success/failure/redaction/lifecycle evidence;
7. separately supply/configure staging-only APNs and/or FCM provider material, keep `PUSH_DELIVERY_ENABLED=false` through preflight, then run the existing push readiness contract before any bounded provider send;
8. collect physical-device/native-build evidence for Push, Steps and Labs only through explicitly authorized native/device execution;
9. keep production credentials, production user data, production Compose and production schedulers untouched.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- isolated staging: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md);
- Labs rollout: [`docs/operations/labs-processing-rollout.md`](operations/labs-processing-rollout.md);
- push rollout: [`docs/operations/push-delivery-rollout.md`](operations/push-delivery-rollout.md);
- Phase 14 external boundaries: [`docs/evidence/phase14-external-boundaries.md`](evidence/phase14-external-boundaries.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
