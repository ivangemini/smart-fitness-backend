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

## Provider prerequisite probe

Temporary evidence-only PR #258 probed prerequisite presence on the authoritative Hermes runner and was closed without merge. The only retained result is:

```text
env_file=true provider_fields=false activation_flags=false
```

This confirms the dedicated staging env exists, but staging-only private-storage/Gemini fields and activation flags are not currently configured. The probe did not print secret values, call Gemini/storage, invoke the Labs worker, mutate staging state or touch production.

Therefore the next Labs step cannot be executed safely until staging-only provider prerequisites are supplied. No additional autonomous source refactor is required to cross that boundary.

## Invariants to preserve

- never copy `.env.production` into staging;
- keep fresh staging-only DB/auth secrets;
- use a staging-only private-storage bucket/namespace and provider credentials;
- PostgreSQL must not join provider egress or expose a host port;
- backend ingress remains loopback-only unless a separately reviewed staging-access design is introduced;
- extracted Labs values remain drafts until explicit confirmation;
- synthetic fixtures only for provider evidence;
- production data, volumes, environment files, credentials and schedulers remain untouched.

## Next work

1. obtain/configure staging-only HTTPS S3-compatible private object-storage credentials and namespace;
2. obtain/configure staging-only Gemini credential/model;
3. enable Labs processing only in the staging environment and recreate only the staging backend;
4. require exact Labs readiness `ready=true` with interpretation disabled;
5. upload one synthetic Labs fixture through the normal staging flow;
6. run `npm run staging:labs-evidence` for the single bounded worker pass;
7. capture privacy-safe success, failure, redaction and lifecycle evidence;
8. keep periodic scheduling disabled until that evidence is complete.

Runbook: [`../operations/isolated-staging.md`](../operations/isolated-staging.md).
