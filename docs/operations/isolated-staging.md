# Isolated Hermes Staging

Updated: 2026-08-16

This runbook creates a non-production Smart Fitness backend on the same Hermes host without reusing the production Docker Compose project, PostgreSQL volume, ports or environment file.

## Isolation contract

Use all of these boundaries together:

- Compose project name: `smart-fitness-staging`;
- Compose file: `deploy/docker-compose.staging.yml`;
- dedicated untracked environment file, for example `/root/smart-fitness-staging.env`;
- dedicated `staging_postgres_data` volume inside the staging Compose project;
- PostgreSQL is reachable only on the staging internal Docker network;
- backend ingress is bound only to `127.0.0.1:${STAGING_HOST_PORT:-3100}`;
- no staging Caddy service and no host ports 80/443;
- backend has a separate Docker egress network only for outbound provider/storage HTTPS;
- Push, Coach, Social uploads and Labs interpretation stay disabled in this staging slice;
- Labs processing starts disabled and is enabled only after readiness prerequisites are configured.

Never copy `.env.production` wholesale into staging. Create fresh staging-only database/auth secrets and use staging-only provider storage namespaces/credentials.

## Prepare the environment

Start from `deploy/staging.env.example` and write an untracked environment file outside the repository. Generate independent random values for:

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

## Initial staging boot

From the repository root:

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

Use a synthetic laboratory document only. Run exactly one bounded processing pass:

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
3. run `npm run staging:config-check`;
4. rebuild/recreate only the `smart-fitness-staging` project;
5. verify loopback `/health` and Labs readiness;
6. leave the production Compose project untouched.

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
