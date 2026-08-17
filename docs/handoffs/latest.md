# Latest Handoff

Updated: 2026-08-17

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/operations baseline: `84dc828aacb1e030215447cc710c63aaa17c930c` (#257).

#257 merged the bounded fail-closed Labs staging evidence gate. Production Labs remains disabled.

## Hermes staging evidence

A bounded action on the authoritative `hermes-backend-ci-01` runner successfully bootstrapped and revalidated the isolated staging project.

Verified runtime state:

- project `smart-fitness-staging`;
- backend `smart-fitness-staging-backend-1` bound only to `127.0.0.1:3100`;
- PostgreSQL `smart-fitness-staging-postgres-1` has no host port;
- staging uses its dedicated PostgreSQL volume/private network and separate provider egress network;
- staging secrets are generated independently and stored in a separate runner-owned `0600` environment file;
- loopback `/health` succeeds;
- Labs readiness is explicitly fail-closed: `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false`;
- no Labs worker/scheduler was enabled and no provider call was required for readiness;
- production Compose, production environment, credentials and user data were not used by the staging bootstrap.

The reusable initial entrypoint is `npm run staging:bootstrap`. #257 also provides `npm run staging:labs-evidence` for the later configured-staging pass. That command refuses unsafe env paths, requires mode `0600`, checks only that required provider fields are populated without printing values, requires exact Labs readiness with `ready=true` and interpretation disabled, then invokes exactly one processing worker pass and emits only aggregate state.

## External prerequisite probes

Temporary evidence-only PR #258 probed Labs prerequisite presence on the authoritative Hermes runner and was closed without merge. The retained result is:

```text
env_file=true provider_fields=false activation_flags=false
```

Temporary evidence-only PR #260 probed Push prerequisite presence on the same runner and was also closed without merge. The retained result is:

```text
env_file=true apns_fields=false fcm_fields=false provider_flags=false master_enabled=false
```

These results confirm that the dedicated staging env exists, but staging-only Labs storage/Gemini material and Push APNs/FCM material are not currently configured. Provider activation flags remain fail-closed. Neither probe printed secret values, called a provider, invoked a worker, mutated staging state or touched production.

Therefore the next configured-provider Labs and Push steps cannot be executed safely until staging-only provider prerequisites are supplied. No additional autonomous backend source refactor is required to cross either boundary.

Detailed evidence: [`../evidence/phase14-external-boundaries.md`](../evidence/phase14-external-boundaries.md).

## Invariants to preserve

- never copy `.env.production` into staging;
- keep fresh staging-only DB/auth secrets;
- use staging-only private-storage and provider credentials;
- PostgreSQL must not join provider egress or expose a host port;
- backend ingress remains loopback-only unless a separately reviewed staging-access design is introduced;
- extracted Labs values remain drafts until explicit confirmation;
- synthetic fixtures/test notifications only for provider evidence;
- keep Push master delivery disabled through provider preflight;
- production data, volumes, environment files, credentials and schedulers remain untouched.

## Next work

1. obtain/configure staging-only HTTPS S3-compatible private object-storage credentials and namespace;
2. obtain/configure staging-only Gemini credential/model;
3. enable Labs processing only in the staging environment and recreate only the staging backend;
4. require exact Labs readiness `ready=true` with interpretation disabled;
5. upload one synthetic Labs fixture through the normal staging flow;
6. run `npm run staging:labs-evidence` for the single bounded worker pass and capture privacy-safe success/failure/redaction/lifecycle evidence;
7. obtain/configure staging-only APNs and/or FCM material, keep `PUSH_DELIVERY_ENABLED=false`, and run the existing push readiness preflight before any bounded provider send;
8. collect physical-device/native-build evidence for Push, Steps and Labs only through separately authorized native/device execution;
9. keep periodic Labs/Push scheduling disabled until the applicable evidence is complete.

Runbooks: [`../operations/isolated-staging.md`](../operations/isolated-staging.md), [`../operations/labs-processing-rollout.md`](../operations/labs-processing-rollout.md), [`../operations/push-delivery-rollout.md`](../operations/push-delivery-rollout.md).
