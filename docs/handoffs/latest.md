# Latest Handoff

Updated: 2026-08-16

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline: `0ab06b98fc1941911d9fcc8f39af588a86cb25e5` (#255).

#254 merged the fail-closed Labs private-processing runtime. #255 merged the isolated Hermes staging topology. Production Labs remains disabled.

## Hermes staging evidence

A bounded PR-only action on the authoritative `hermes-backend-ci-01` runner successfully bootstrapped and then revalidated the isolated staging project.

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

The temporary PR-only CI hook used to obtain Hermes runtime evidence has been removed. The bounded reusable entrypoint is `npm run staging:bootstrap`; it validates source isolation, initial fail-closed staging env values, loopback health and Labs readiness.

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
3. enable Labs processing only in the staging environment and require readiness `ready=true`;
4. upload/process one synthetic Labs fixture and run exactly one bounded processing worker pass;
5. capture privacy-safe success, failure, redaction and lifecycle evidence;
6. keep periodic scheduling disabled until that evidence is complete.

Runbook: [`../operations/isolated-staging.md`](../operations/isolated-staging.md).
