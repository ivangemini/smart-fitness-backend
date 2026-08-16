# Latest Handoff

Updated: 2026-08-17

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest verified Hermes staging source baseline: `e67e446c7819ae531da35f8a9a00c6c17eb50bad`.

The fail-closed Labs private-processing runtime and isolated Hermes staging topology are merged. Production Labs remains disabled.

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

The reusable initial entrypoint is `npm run staging:bootstrap`. The pre-credential source package also provides `npm run staging:labs-evidence` for the later configured-staging pass. That command refuses unsafe env paths, requires mode `0600`, checks only that required provider fields are populated without printing values, requires exact Labs readiness with `ready=true` and interpretation disabled, then invokes exactly one processing worker pass and emits only aggregate state.

The evidence runner does not configure credentials, create storage, upload a fixture, enable a scheduler or touch production.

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

1. obtain/configure staging-only private object-storage credentials and namespace;
2. obtain/configure staging-only Gemini credential/model;
3. enable Labs processing only in the staging environment and recreate only the staging backend;
4. upload one synthetic Labs fixture through the normal staging flow;
5. run `npm run staging:labs-evidence` for the single bounded worker pass;
6. capture privacy-safe success, failure, redaction and lifecycle evidence;
7. keep periodic scheduling disabled until that evidence is complete.

Runbook: [`../operations/isolated-staging.md`](../operations/isolated-staging.md).
