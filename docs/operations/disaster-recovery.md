# Smart Fitness Backend — Disaster Recovery Runbook

Updated: 2026-08-12

## Purpose

This is the canonical operational recovery procedure for rebuilding the Smart Fitness backend after loss of the original host, PostgreSQL volume, local working copies, or deployment state. It does not contain real secrets. Exact code, migrations, current Git history, `docs/deployment.md`, `.env.production.example`, and `docker-compose.prod.yml` override stale prose.

Production API authority: `https://api.peptonio.com`.

## Recovery objectives

A successful recovery restores, in order:

1. repository and exact application source;
2. host runtime and firewall boundary;
3. secret-backed production environment;
4. PostgreSQL data from the newest verified backup when data must be preserved;
5. schema/migrations and backend service;
6. Caddy/TLS and public API reachability;
7. provider-backed capabilities only after their individual configuration gates are verified;
8. workers/timers only after backend and provider state are healthy;
9. application-level smoke evidence.

Do not rotate credentials, change DNS, execute production migrations, restore production data, activate providers, or redeploy production merely to test this document. Those remain explicit operational actions.

## Source of truth

Repositories:

- backend: `ivangemini/smart-fitness-backend`;
- mobile: `ivangemini/smart-fitness-app`.

Core backend stack:

- Node.js 22 LTS;
- TypeScript / Fastify;
- PostgreSQL 16;
- Drizzle ORM migrations;
- Docker Compose;
- Caddy 2 reverse proxy and automatic TLS.

Primary recovery files:

- `README.md`;
- `AGENTS.md`;
- `docs/project-context.md`;
- `docs/current-status.md`;
- `docs/deployment.md`;
- `.env.production.example`;
- `docker-compose.prod.yml`;
- `Dockerfile`;
- `deploy/Caddyfile`;
- `deploy/systemd/*` and `deploy/operations/*` for optional workers/provider operations.

## Production topology

Expected network boundary:

```text
Internet
  -> 80/443
  -> Caddy
  -> backend:3000 (private Docker network)
  -> PostgreSQL:5432 (private Docker network)
```

Publicly expose only SSH if required plus ports 80/443. PostgreSQL 5432 and backend 3000 must not be publicly reachable.

Persistent Docker state:

- `postgres_data` — authoritative PostgreSQL data;
- `caddy_data` — TLS/certificate state;
- `caddy_config` — Caddy runtime state.

The PostgreSQL backup is the critical recoverable user-data asset. Caddy state can be regenerated if DNS is correct and certificate issuance is available.

## Required external recovery material

The repository intentionally does not contain real secret values. Before a production recovery, the operator must have access to an approved secret store or equivalent record containing at least:

- `APP_DOMAIN`;
- `POSTGRES_PASSWORD` and matching `DATABASE_URL`;
- `AUTH_ACCESS_TOKEN_SECRET`;
- `AUTH_REFRESH_TOKEN_SECRET`;
- any enabled provider credentials;
- backup decryption passphrase/key material;
- DNS registrar/provider access;
- VPS/host access;
- object-storage/CDN credentials if managed media is active;
- password-reset delivery credentials if active.

Missing provider credentials do not justify inventing replacements. Disabled capabilities should remain disabled until the normal activation contract is satisfied.

## Environment reconstruction

Create production environment from the repository template:

```bash
cp .env.production.example .env.production
```

Populate real values through the approved secret store. Never commit `.env.production`.

Minimum Compose-required variables:

```text
APP_DOMAIN
POSTGRES_PASSWORD
DATABASE_URL
AUTH_ACCESS_TOKEN_SECRET
AUTH_REFRESH_TOKEN_SECRET
```

Validate Compose interpolation without printing secrets:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config >/dev/null
```

Optional provider sections in `.env.production.example` are capability-gated and must retain safe disabled defaults until verified.

## Clean-host bootstrap

On a replacement Linux host:

1. Install Git, Docker Engine and Docker Compose plugin using the platform-approved packages.
2. Configure host firewall so only SSH if required plus 80/443 are publicly reachable.
3. Clone `ivangemini/smart-fitness-backend` and checkout the intended recovery commit/tag/main after verifying provenance.
4. Create `.env.production` from `.env.production.example` using the approved secret source.
5. Verify DNS for `APP_DOMAIN` points to the replacement host before expecting public TLS issuance.
6. Do not start provider workers yet.

For a fresh empty environment the stack is started with:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

The backend production entrypoint waits for PostgreSQL readiness, runs `npm run db:migrate`, then starts Fastify. For disaster recovery involving existing user data, restore the database deliberately before treating the environment as healthy.

## Database backup

Canonical baseline backup command from `docs/deployment.md`:

```bash
mkdir -p /srv/backups/smart-fitness-backend
export BACKUP_PASSPHRASE='set-from-approved-secret-store'
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -salt \
  -out /srv/backups/smart-fitness-backend/postgres-$(date -u +%Y%m%dT%H%M%SZ).sql.gz.enc \
  -pass env:BACKUP_PASSPHRASE
```

Operational minimum:

- retain at least seven daily backups;
- keep backups outside any public web directory;
- keep at least one copy outside the primary VPS/host failure domain;
- record UTC creation time and recovery source commit where practical;
- periodically verify that a backup decrypts and restores into a non-production database.

A backup that has never been test-restored is not considered proven recovery evidence.

## Database restore

Before restore:

1. identify the newest known-good encrypted backup;
2. record its timestamp and provenance;
3. verify the target database is the intended recovery target;
4. prevent live client writes during destructive/authoritative restoration;
5. ensure the correct `BACKUP_PASSPHRASE` is loaded without printing it.

Baseline restore pipeline:

```bash
export BACKUP_PASSPHRASE='set-from-approved-secret-store'
openssl enc -d -aes-256-cbc -pbkdf2 \
  -in /srv/backups/smart-fitness-backend/<backup>.sql.gz.enc \
  -pass env:BACKUP_PASSPHRASE \
  | gunzip \
  | docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

After restoring the dump, bring the backend to the intended source revision and apply only its reviewed forward-safe migrations using the repository's normal migration path. Do not manually edit schema state to make migrations appear complete.

## Public API and TLS recovery

`deploy/Caddyfile` is the reverse-proxy source. After DNS points to the host and the backend is healthy, Caddy should obtain/renew TLS automatically.

Required checks:

```text
HTTP -> HTTPS redirect
GET https://$APP_DOMAIN/health -> 200
backend:3000 not publicly exposed
PostgreSQL:5432 not publicly exposed
```

If TLS fails, verify DNS, firewall, public ports and Caddy logs before changing application code.

## Provider and media recovery

Provider-backed features must recover fail-closed. `.env.production.example` documents the capability selectors and credentials for:

- FatSecret / Open Food Facts;
- structured Coach model provider;
- Social text moderation;
- private object storage;
- immutable public media delivery/CDN;
- Amazon Rekognition classifier/OCR;
- password-reset delivery.

Do not enable a provider solely because credentials are available. Preserve its existing enablement/readiness gate and corresponding deployment/operations evidence.

Managed-media workers and timers under `deploy/systemd/` and `deploy/operations/` are restored only after PostgreSQL, backend, object storage, delivery and moderation dependencies are verified.

## Application verification after recovery

Minimum backend smoke sequence:

```text
GET /health
POST /v1/auth/register (with a dedicated recovery-test account where policy permits)
POST /v1/auth/login
GET /v1/auth/me
GET /v1/user
POST /v1/auth/refresh
GET /v1/sync/status
bounded sync push/pull round trip
logout/session invalidation
```

Then verify only the production capabilities that are actually configured and authorized, including Social/Stories/media/Coach where applicable.

For restored production data, additionally verify ownership isolation, one known account record count or invariant, migration state, and that no test/recovery account polluted protected production evidence.

## Recovery acceptance criteria

Recovery is complete only when:

- correct source revision is identified;
- environment validates without leaking secrets;
- PostgreSQL is healthy and expected data is present;
- migrations match the checked-out source revision;
- `/health` returns 200 over HTTPS;
- auth and revisioned sync smoke checks pass;
- private ports remain inaccessible externally;
- enabled providers pass their own readiness checks;
- required workers/timers are running only where authorized;
- the mobile client can reach the recovered API using its documented production base URL;
- the recovery event, backup timestamp and validation evidence are recorded.

## Known external gaps to keep maintained

This repository cannot prove the current values or ownership of external infrastructure. Maintain a separate non-secret inventory that records, without secret values:

- VPS provider/account and recovery access path;
- DNS registrar/provider and zone owner;
- secret-store location and recovery owner;
- actual automated backup schedule, off-host destination, retention and last tested restore date;
- object-storage/CDN provider and bucket/namespace identifiers when active;
- model/moderation/OCR/email provider account identifiers when active;
- operational alerting/monitoring ownership if introduced.

Never place passwords, API keys, private signing keys, backup passphrases or recovery codes in this Markdown file.