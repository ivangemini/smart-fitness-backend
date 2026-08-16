# Smart Fitness Backend Current Status

Updated: 2026-08-16

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline: `c88410455fa9428724910bfc66da5846f7c4070a` (#254);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

## Current state

- **Push:** source/CI complete for the reviewed architecture; configured-provider/device/deployment evidence remains.
- **Labs interpretation:** fail-closed model-backed interpretation composition is merged and disabled by default.
- **Labs processing:** #254 merged fail-closed private-storage + Gemini extraction composition, privacy-safe readiness, a bounded one-shot worker and rollout templates.
- **Labs lifecycle:** extracted rows remain review drafts until explicit user confirmation.
- **Stories:** source-complete; runtime/device/deployment evidence only unless a defect is reproduced.

## Runtime evidence checkpoint

Hermes verification after #254 showed that the only existing backend deployment is production. Labs readiness correctly returned unready with processing, private storage and Gemini configuration absent. No production Labs activation was attempted.

The active infrastructure package adds an isolated non-production topology for the same Hermes host:

- Compose project `smart-fitness-staging`;
- dedicated staging PostgreSQL volume and private DB network;
- backend ingress bound only to loopback port 3100 by default;
- no Caddy and no host 80/443 listeners;
- a separate backend egress network for staging-only storage/Gemini HTTPS;
- independent untracked staging environment file and fresh auth/database secrets;
- Push, Coach and Social provider surfaces disabled;
- Labs processing disabled for initial boot;
- source validation that locks these isolation invariants.

Runbook: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md).

## Next runtime work

1. merge the isolated staging topology only after Backend CI is green;
2. create fresh staging-only secrets on Hermes without copying `.env.production`;
3. boot the `smart-fitness-staging` Compose project with Labs disabled and verify loopback `/health`;
4. configure staging-only private storage + Gemini credentials and require `labs:processing-readiness` to return ready;
5. process one synthetic Labs fixture with one bounded worker pass and capture privacy-safe evidence;
6. keep production credentials, production user data and production worker scheduling untouched during staging evidence.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- isolated staging: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md);
- Labs rollout: [`docs/operations/labs-processing-rollout.md`](operations/labs-processing-rollout.md);
- push rollout: [`docs/operations/push-delivery-rollout.md`](operations/push-delivery-rollout.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
