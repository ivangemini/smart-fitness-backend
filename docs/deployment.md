# smart-fitness-backend deployment

## Stack

- Fastify backend
- PostgreSQL 16
- Caddy reverse proxy with automatic TLS

## Production topology

- Public ports: `80`, `443`
- Private/internal only: backend `3000`, PostgreSQL `5432`
- Reverse proxy: `deploy/Caddyfile`
- Compose file: `docker-compose.prod.yml`

## Peptonio domain allocation

Current production authority:

- `api.peptonio.com` — production Fastify API;
- `peptonio.com` and `www.peptonio.com` — currently redirect through `deploy/Caddyfile` to `APP_DOMAIN`; they are not yet an independent public website.

Reserved source target introduced by the admin-console package:

- `admin.peptonio.com` — private web admin console, intended to be deployed independently from the backend with `admin-console` as the web-project root.

A source merge does not change DNS, Caddy production configuration, hosting, certificates, backend environment values or admin authorization. `admin.peptonio.com` must be deliberately connected to its web deployment after source validation. The existing `api.peptonio.com` backend remains authoritative for admin data.

The admin console uses a server-side BFF boundary. Browser requests terminate at the Next.js application; that server calls `api.peptonio.com`. Backend access and refresh tokens remain in `HttpOnly` cookies and are not exposed through browser-readable storage or public environment variables.

## Production env vars

For Docker Compose deployments, copy `.env.production.example` to `.env.production` and fill in real values. For direct `npm run start:production` deployments, copy `.env.example` to `.env`.

Required for `npm run start:production`:

- `DATABASE_URL`
- `AUTH_ACCESS_TOKEN_SECRET`
- `AUTH_REFRESH_TOKEN_SECRET`

Required by `docker-compose.prod.yml` before the stack can render:

- `APP_DOMAIN`
- `POSTGRES_PASSWORD`
- `DATABASE_URL`
- `AUTH_ACCESS_TOKEN_SECRET`
- `AUTH_REFRESH_TOKEN_SECRET`

Recommended production settings:

- `NODE_ENV=production`
- `PORT=3000`
- `HOST=0.0.0.0`
- `LOG_LEVEL=info`
- `AUTH_ISSUER`
- `AUTH_AUDIENCE`
- `CORS_ALLOWLIST`
- `TRUST_PROXY`

Admin console backend access remains disabled unless both are deliberately configured:

- `ADMIN_CONSOLE_ENABLED=true`;
- `ADMIN_USER_EMAILS=<comma-separated existing operator accounts>`.

The current admin gate is an initial server-side operator allowlist, not the final persisted multi-role RBAC model. Keep the switch false and the allowlist empty in environments where the console has not been explicitly activated.

Notes:

- Do **not** commit `.env.production`.
- Do **not** commit `.env`.
- Use secrets with at least 32 characters.
- Keep `DATABASE_URL` pointed at the internal Docker hostname `postgres`.
- `POSTGRES_PASSWORD` and the password inside `DATABASE_URL` must match when using the bundled PostgreSQL service.
- FatSecret is optional. If any required FatSecret credential is blank, the backend starts and uses `LocalFoodProvider`.

Optional FatSecret Basic settings:

- `FATSECRET_CLIENT_ID`
- `FATSECRET_CLIENT_SECRET`
- `FATSECRET_SCOPE=basic`
- `FATSECRET_TOKEN_URL=https://oauth.fatsecret.com/connect/token`
- `FATSECRET_API_BASE_URL=https://platform.fatsecret.com/rest/server.api`
- `OPEN_FOOD_FACTS_BASE_URL=https://world.openfoodfacts.org`
- `OPEN_FOOD_FACTS_USER_AGENT=Peptonio - Backend - Version 1.0.1`
- `FOOD_PROVIDER_PRIMARY_TIMEOUT_MS=1500`
- `FOOD_CACHE_ENABLED=true`

FatSecret credentials live only in backend environment files. They must not be added to the Expo app or returned in API responses.

## Minimal direct `.env`

Use this shape for direct VPS starts with `npm run start:production`; fill values locally without committing the file:

```dotenv
NODE_ENV=production
PORT=3000
HOST=0.0.0.0
LOG_LEVEL=info
DATABASE_URL=
AUTH_ACCESS_TOKEN_SECRET=
AUTH_REFRESH_TOKEN_SECRET=
AUTH_ACCESS_TOKEN_TTL_SECONDS=900
AUTH_REFRESH_TOKEN_TTL_SECONDS=2592000
AUTH_ISSUER=smart-fitness-backend
AUTH_AUDIENCE=smart-fitness-backend
CORS_ALLOWLIST=
TRUST_PROXY=true
ADMIN_CONSOLE_ENABLED=false
ADMIN_USER_EMAILS=
```

Add FatSecret only after the required production values above are present:

```dotenv
FATSECRET_CLIENT_ID=
FATSECRET_CLIENT_SECRET=
FATSECRET_SCOPE=basic
FATSECRET_TOKEN_URL=https://oauth.fatsecret.com/connect/token
FATSECRET_API_BASE_URL=https://platform.fatsecret.com/rest/server.api
OPEN_FOOD_FACTS_BASE_URL=https://world.openfoodfacts.org
OPEN_FOOD_FACTS_USER_AGENT=Peptonio - Backend - Version 1.0.1
FOOD_PROVIDER_PRIMARY_TIMEOUT_MS=1500
FOOD_CACHE_ENABLED=true
```

## Verify env without printing secrets

After `npm run build`, validate the current `.env`/process environment without printing values:

```bash
node --input-type=module -e "import('./dist/config/env.js').then(({ loadEnv }) => { loadEnv(); console.log('env ok') })"
```

For Compose, verify interpolation without printing the rendered config:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config >/dev/null
```

## Deploy

```bash
cp .env.production.example .env.production
# edit the file with real values

docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

The backend container starts with a production entrypoint that:

1. waits for PostgreSQL readiness;
2. runs `npm run db:migrate`;
3. starts the Fastify server.

## Admin console deployment

The `admin-console/` directory is a standalone Next.js application. A web host such as Vercel should use that directory as its Root Directory rather than building the repository root as a Next.js application.

Server-only console environment:

```dotenv
ADMIN_BACKEND_BASE_URL=https://api.peptonio.com
```

After the web build is validated, `admin.peptonio.com` can be attached to that deployment through the DNS/hosting provider. DNS mutation and production activation remain separate explicit operational actions; they are not performed by source merges.

## Health checks

- `GET https://$APP_DOMAIN/health`
- backend container healthcheck uses `/health`
- PostgreSQL healthcheck uses `pg_isready`

## Verification checklist

- HTTP redirects to HTTPS
- TLS certificate is issued by Caddy and renews automatically
- `/health` returns `200`
- register/login/me/refresh/logout still work over HTTPS
- admin routes return `403` while the console switch is disabled
- an enabled admin route still rejects authenticated accounts outside the allowlist
- PostgreSQL port is not publicly reachable

## Firewall

Allow only:

- `22/tcp` for SSH, if needed
- `80/tcp` and `443/tcp` for the web stack

Block/publicly deny:

- `5432/tcp`
- any other app ports

## Backup foundation

A minimal encrypted backup can be made with:

```bash
mkdir -p /srv/backups/smart-fitness-backend
export BACKUP_PASSPHRASE='choose-a-strong-passphrase'
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -out /srv/backups/smart-fitness-backend/postgres-$(date -u +%Y%m%dT%H%M%SZ).sql.gz.enc -pass env:BACKUP_PASSPHRASE
```

Retention guidance:

- keep at least 7 daily backups;
- keep longer if you have enough storage;
- store backups outside the public web directory.

Restore example:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -in /srv/backups/smart-fitness-backend/<backup>.sql.gz.enc -pass env:BACKUP_PASSPHRASE \
  | gunzip \
  | docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```
