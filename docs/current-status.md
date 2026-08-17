# Smart Fitness Backend Current Status

Updated: 2026-08-17

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/operations baseline: `bd98b1184e0153b3c7b9dfda7a47f3365b6e208f` (#261);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

## Current state

- **Push:** source/CI complete for the reviewed architecture; configured-provider/device/deployment evidence remains. Hermes prerequisite probe #260 confirms staging APNs/FCM provider material is not currently configured and delivery remains disabled.
- **Labs interpretation:** fail-closed model-backed interpretation composition is merged and disabled by default.
- **Labs processing:** fail-closed private-storage + Gemini extraction composition, privacy-safe readiness and the bounded one-shot worker are implemented.
- **Isolated staging:** the separate Hermes Compose topology has loopback-only backend ingress, a dedicated PostgreSQL volume/private network, separate egress and fail-closed providers.
- **Staging Labs evidence:** #257 merged `npm run staging:labs-evidence`, a credential-blind exact-readiness gate that can run one worker pass only after staging-only provider prerequisites are configured.
- **Labs lifecycle:** extracted rows remain review drafts until explicit user confirmation.
- **Stories:** source/CI plus isolated backend staging route/auth/account-lifecycle evidence are complete. Physical-device/mobile presentation and any media/provider-specific runtime evidence remain separate gates.

## Hermes staging runtime evidence

The authoritative `hermes-backend-ci-01` self-hosted runner bootstrapped and revalidated the isolated staging topology without using production Compose, production credentials or production user data.

Observed runtime invariants:

- Compose project: `smart-fitness-staging`;
- backend ingress: `127.0.0.1:3100 -> 3000/tcp` only;
- PostgreSQL: container `5432/tcp` only, with no host port;
- dedicated staging state/network topology remained in use;
- staging environment remained separate under the runner account with mode `0600`;
- loopback `/health` succeeded;
- Labs readiness remained fail-closed: `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false`.

After #261 merged the permanent bounded `npm run staging:stories-evidence` command, temporary evidence-only PR #262 ran it on Hermes and closed without merge. The retained privacy-safe result is:

```text
registered=true profileReady=true authenticatedListReady=true freshAccountIsolated=true unauthenticatedFailClosed=true accountDeleted=true deletedSessionRejected=true ready=true
```

The run created one synthetic account, initialized its Social profile, verified the authenticated empty Stories list and unauthenticated 401 behavior, deleted the account, and verified the deleted session was rejected. No media/provider call, scheduler, persistent fixture or production surface was used. The same exact-head Backend CI run passed lint, formatting, build, production-config validation, staging isolation validation and the full non-PostgreSQL suite (93 test files / 558 tests passed).

## External prerequisite probes

Temporary evidence-only PR #258 recorded the Labs prerequisite boundary:

```text
env_file=true provider_fields=false activation_flags=false
```

Temporary evidence-only PR #260 recorded the Push prerequisite boundary:

```text
env_file=true apns_fields=false fcm_fields=false provider_flags=false master_enabled=false
```

These probes printed no credential values and made no provider call. They establish that the remaining configured-provider Labs and Push evidence is blocked on staging-only external material rather than missing backend source/runtime plumbing.

Detailed privacy-safe evidence: [`docs/evidence/phase14-external-boundaries.md`](evidence/phase14-external-boundaries.md).

Runbook: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md).

## Remaining Phase 14 gates

1. supply/configure staging-only **HTTPS** S3-compatible private object storage and Gemini material, then require Labs `ready=true` with interpretation disabled and run one synthetic `staging:labs-evidence` pass;
2. supply/configure staging-only APNs and/or FCM material, keep master push delivery disabled through preflight, then perform bounded provider evidence;
3. collect physical-device/native-build evidence for Push, Steps and Labs, including real permissions, reads/delivery and UI behavior;
4. collect remaining mobile/device Stories evidence where applicable;
5. keep production credentials, production user data, production Compose and production schedulers untouched until deliberate rollout.

No additional ordinary autonomous backend source package is currently identified for Phase 14. Further source changes should be driven by a reproduced defect or a newly reviewed contract.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- isolated staging: [`docs/operations/isolated-staging.md`](operations/isolated-staging.md);
- Labs rollout: [`docs/operations/labs-processing-rollout.md`](operations/labs-processing-rollout.md);
- push rollout: [`docs/operations/push-delivery-rollout.md`](operations/push-delivery-rollout.md);
- Phase 14 external boundaries: [`docs/evidence/phase14-external-boundaries.md`](evidence/phase14-external-boundaries.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
