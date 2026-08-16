# Smart Fitness Backend Current Status

Updated: 2026-08-16

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline: `0ab06b98fc1941911d9fcc8f39af588a86cb25e5` (#255);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

## Current state

- **Push:** source/CI complete for the reviewed architecture; configured-provider/device/deployment evidence remains.
- **Labs interpretation:** fail-closed model-backed interpretation composition is merged and disabled by default.
- **Labs processing:** #254 merged fail-closed private-storage + Gemini extraction composition, privacy-safe readiness, a bounded one-shot worker and rollout templates.
- **Isolated staging:** #255 merged a separate Hermes Compose topology with loopback-only backend ingress, a dedicated PostgreSQL volume/private network, separate egress and fail-closed providers.
- **Labs lifecycle:** extracted rows remain review drafts until explicit user confirmation.
- **Stories:** source-complete; runtime/device/deployment evidence only unless a defect is reproduced.

## Hermes staging runtime evidence

A bounded PR-only CI hook on the authoritative `hermes-backend-ci-01` self-hosted runner bootstrapped and revalidated the isolated staging topology without using the production Compose project or production environment file.

Observed runtime invariants:

- Compose project: `smart-fitness-staging`;
- containers: `smart-fitness-staging-backend-1` and `smart-fitness-staging-postgres-1`;
- backend host ingress: `127.0.0.1:3100 -> 3000/tcp` only;
- PostgreSQL: container `5432/tcp` only, with no host port;
- dedicated staging volume/network topology remained in use;
- staging environment is stored separately under the self-hosted runner account with mode `0600`;
- loopback `/health` succeeded after startup;
- privacy-safe Labs readiness passed with `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false`;
- no staging private-storage or Gemini credentials were configured;
- no Labs worker or scheduler was enabled;
- production Compose, production credentials and production user data were not used by the bootstrap flow.

The temporary PR-only CI bootstrap hook was removed after evidence collection. The reusable `npm run staging:bootstrap` command remains as the bounded operational entrypoint and includes source isolation, staging-env, loopback health and fail-closed Labs readiness checks.

Runbook: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md).

## Next runtime work

1. keep the isolated staging project running fail-closed until staging-only provider prerequisites exist;
2. configure a **staging-only** private object-storage bucket/namespace and credentials;
3. configure a **staging-only** Gemini credential/model;
4. set Labs processing/provider flags only in the staging environment and require `labs:processing-readiness` to return `ready=true`;
5. process one synthetic Labs fixture with one bounded worker pass and capture privacy-safe success/error/redaction evidence;
6. do not enable a periodic Labs scheduler until the synthetic evidence passes;
7. keep production credentials, production user data, production Compose and production schedulers untouched.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- isolated staging: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md);
- Labs rollout: [`docs/operations/labs-processing-rollout.md`](operations/labs-processing-rollout.md);
- push rollout: [`docs/operations/push-delivery-rollout.md`](operations/push-delivery-rollout.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
