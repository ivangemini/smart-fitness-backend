# Isolated Hermes Staging

Updated: 2026-08-17

This runbook creates a non-production Smart Fitness backend on the same Hermes host without reusing the production Docker Compose project, PostgreSQL volume, ports or environment file.

## Isolation contract

Use all of these boundaries together:

- Compose project name: `smart-fitness-staging`;
- Compose file: `deploy/docker-compose.staging.yml`;
- dedicated untracked environment file outside the repository;
- dedicated `staging_postgres_data` volume inside the staging Compose project;
- PostgreSQL is reachable only on the staging internal Docker network;
- backend ingress is bound only to `127.0.0.1:${STAGING_HOST_PORT:-3100}`;
- no staging Caddy service and no host ports 80/443;
- backend has a separate Docker egress network only for outbound provider/storage HTTPS;
- Push, Coach, Social uploads and Labs interpretation stay disabled in this staging slice;
- Labs processing starts disabled and is enabled only after readiness prerequisites are configured.

Never copy `.env.production` wholesale into staging. Create fresh staging-only database/auth secrets and use staging-only provider storage namespaces/credentials.

## Bounded bootstrap command

The preferred initial bootstrap/update entrypoint is:

```bash
npm run staging:bootstrap
```

It performs the following bounded checks/actions:

- validates the staging Compose isolation contract;
- creates an independent environment at `${HOME}/.smart-fitness/staging.env` when one does not already exist, with mode `0600` and fresh staging-only database/auth secrets;
- refuses initial bootstrap unless Labs processing, extraction and private storage remain fail-closed;
- builds/recreates only the `smart-fitness-staging` Compose project;
- waits for loopback `/health`;
- verifies the privacy-safe Labs readiness manifest remains `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false` before provider credentials are configured.

Set `SMART_FITNESS_STAGING_ENV_FILE` only when a different dedicated staging env path is required. Never point it at `.env.production`.

## Prepare the environment manually

If the bounded bootstrap command cannot be used, start from `deploy/staging.env.example` and write an untracked environment file outside the repository. Generate independent random values for:

- `POSTGRES_PASSWORD`;
- `AUTH_ACCESS_TOKEN_SECRET`;
- `AUTH_REFRESH_TOKEN_SECRET`.

Do not print generated values into ordinary logs.

Initially leave:

```text
LAB_PROCESSING_ENABLED=false
LAB_EXTRACTION_PROVIDER=unavailable
PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable
```

Validate the source topology before starting containers:

```bash
npm run staging:config-check
```

## Manual initial staging boot

From the repository root, using a dedicated staging env file such as `/root/smart-fitness-staging.env`:

```bash
docker compose \
  -p smart-fitness-staging \
  --env-file /root/smart-fitness-staging.env \
  -f deploy/docker-compose.staging.yml \
  up -d --build
```

The backend image uses `start:production`, which waits for the staging PostgreSQL instance and applies forward migrations to that staging database before listening. This must never point at the production `DATABASE_URL`.

Verify only the staging project:

```bash
docker compose \
  -p smart-fitness-staging \
  --env-file /root/smart-fitness-staging.env \
  -f deploy/docker-compose.staging.yml \
  ps

curl --fail --silent http://127.0.0.1:${STAGING_HOST_PORT:-3100}/health
```

Do not use `docker compose down -v` for routine staging updates. Preserve the staging volume unless an explicit disposable-staging reset is approved.

## Labs readiness

With Labs still disabled, run readiness inside the staging backend container:

```bash
docker compose \
  -p smart-fitness-staging \
  --env-file /root/smart-fitness-staging.env \
  -f deploy/docker-compose.staging.yml \
  exec -T backend npm run labs:processing-readiness
```

A disabled/unready result is expected until staging-only private storage and Gemini values are supplied.

Configure only staging credentials/namespace, then set:

```text
LAB_PROCESSING_ENABLED=true
LAB_EXTRACTION_PROVIDER=gemini
PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible
```

Recreate only the staging backend container and require readiness `ready=true` before any worker invocation.

## Bounded evidence

Use a synthetic laboratory document only. After the synthetic fixture has been uploaded through the normal staging Labs flow, the preferred evidence command is:

```bash
npm run staging:labs-evidence
```

The command is deliberately credential-blind: it reads only the dedicated staging env path, checks that the required staging-only configuration fields are non-empty without printing their values, requires mode `0600`, rejects production/repository env paths, validates `ready=true` with Labs interpretation still disabled, and invokes exactly one processing worker pass. Its output is limited to privacy-safe readiness and aggregate worker state.

It does **not** create credentials, create buckets, upload a document, enable a scheduler, modify production, or retry the worker. If readiness is not exact, it exits before the worker invocation.

The equivalent manual worker command remains:

```bash
docker compose \
  -p smart-fitness-staging \
  --env-file /root/smart-fitness-staging.env \
  -f deploy/docker-compose.staging.yml \
  exec -T backend npm run labs:processing-worker
```

Do not install/enable the periodic Labs timer until synthetic provider/storage/error/redaction evidence has passed.

## Safe update

For a newer validated backend SHA:

1. fast-forward the clean repository checkout;
2. keep the staging env file outside the repository;
3. run `npm run staging:bootstrap` while Labs remains fail-closed, or perform the equivalent manual checks;
4. verify loopback `/health` and Labs readiness;
5. leave the production Compose project untouched.

## Stop without deleting data

```bash
docker compose \
  -p smart-fitness-staging \
  --env-file /root/smart-fitness-staging.env \
  -f deploy/docker-compose.staging.yml \
  stop
```

## Evidence to retain

Record only:

- exact deployed source SHA;
- staging Compose project name;
- loopback health result;
- migration/startup success;
- privacy-safe readiness booleans;
- synthetic document lifecycle/worker aggregate result;
- rollback/disable actions.

Do not retain staging or production secrets, signed URLs, object keys, raw provider responses, real medical documents or production user identifiers.
