# Latest Handoff

Updated: 2026-08-17

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/operations baseline: `bd98b1184e0153b3c7b9dfda7a47f3365b6e208f` (#261).

#257 merged the bounded fail-closed Labs staging evidence gate. #261 merged the permanent bounded Stories staging evidence command. Production Labs and push delivery remain disabled.

## Hermes staging evidence

The authoritative `hermes-backend-ci-01` runner revalidated the isolated staging project:

- project `smart-fitness-staging`;
- backend bound only to `127.0.0.1:3100`;
- PostgreSQL has no host port and retains dedicated staging state/private networking;
- staging environment remains separate from the repository/production environment and mode `0600`;
- loopback `/health` succeeds;
- Labs remains fail-closed: `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false`.

Temporary evidence-only PR #262 then ran the permanent `npm run staging:stories-evidence` command and closed without merge. Retained result:

```text
registered=true profileReady=true authenticatedListReady=true freshAccountIsolated=true unauthenticatedFailClosed=true accountDeleted=true deletedSessionRejected=true ready=true
```

The bounded run used one synthetic account, verified the authenticated empty Stories list and unauthenticated fail-closed behavior, deleted the account and verified session revocation. It made no media/provider call, enabled no scheduler, retained no fixture and touched no production surface. Its Backend CI also passed lint, formatting, build, production-config/staging-isolation validation and the full non-PostgreSQL test suite.

Stories therefore no longer has an unverified basic backend staging route/auth/account-lifecycle boundary. Remaining Stories work is device/mobile/runtime evidence outside this bounded server probe, plus fixes only if a concrete defect is reproduced.

## External prerequisite probes

Labs prerequisite probe #258 retained:

```text
env_file=true provider_fields=false activation_flags=false
```

Push prerequisite probe #260 retained:

```text
env_file=true apns_fields=false fcm_fields=false provider_flags=false master_enabled=false
```

The dedicated staging env exists, but staging-only Labs storage/Gemini material and Push APNs/FCM material are not configured. Neither probe printed secrets, called a provider or touched production. The configured-provider Labs and Push gates therefore cannot proceed until external staging-only material is supplied; no additional autonomous backend source refactor is required to cross those gates.

Detailed evidence: [`../evidence/phase14-external-boundaries.md`](../evidence/phase14-external-boundaries.md).

## Invariants to preserve

- never copy `.env.production` into staging;
- keep staging-only DB/auth/provider material separate from production;
- require HTTPS private object storage under the current Labs security contract;
- PostgreSQL must not expose a host port or join provider egress;
- backend staging ingress remains loopback-only unless separately reviewed;
- extracted Labs values remain drafts until explicit confirmation;
- synthetic fixtures/test notifications only for provider evidence;
- keep Push master delivery disabled through provider preflight;
- production data, volumes, credentials and schedulers remain untouched.

## Next work

1. obtain/configure staging-only HTTPS S3-compatible private object storage and Gemini credentials/model;
2. enable Labs processing only in staging, require exact `ready=true` with interpretation disabled, upload one synthetic fixture and run exactly one `staging:labs-evidence` worker pass;
3. obtain/configure staging-only APNs and/or FCM material, keep `PUSH_DELIVERY_ENABLED=false` through readiness preflight, then run bounded provider evidence;
4. collect physical-device/native-build evidence for Push, Steps and Labs;
5. collect remaining mobile/device Stories evidence where applicable;
6. otherwise make Phase 14 source changes only for reproduced defects or newly reviewed contracts.

At this checkpoint the ordinary autonomous backend source portion of Phase 14 is exhausted. Remaining gates depend on external provider material, native/device execution or deliberate rollout.

Runbooks: [`../operations/isolated-staging.md`](../operations/isolated-staging.md), [`../operations/labs-processing-rollout.md`](../operations/labs-processing-rollout.md), [`../operations/push-delivery-rollout.md`](../operations/push-delivery-rollout.md).
