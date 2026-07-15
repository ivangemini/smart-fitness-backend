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

## Production env vars
Copy `.env.production.example` to `.env.production` and fill in real values:
- `APP_DOMAIN`
- `DATABASE_URL`
- `NODE_ENV=production`
- `PORT=3000`
- `AUTH_ACCESS_TOKEN_SECRET`
- `AUTH_REFRESH_TOKEN_SECRET`
- `AUTH_ISSUER`
- `AUTH_AUDIENCE`
- `CORS_ALLOWLIST`
- `TRUST_PROXY`

Notes:
- Do **not** commit `.env.production`.
- Use secrets with at least 32 characters.
- Keep `DATABASE_URL` pointed at the internal Docker hostname `postgres`.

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

## Health checks
- `GET https://$APP_DOMAIN/health`
- backend container healthcheck uses `/health`
- PostgreSQL healthcheck uses `pg_isready`

## Verification checklist
- HTTP redirects to HTTPS
- TLS certificate is issued by Caddy and renews automatically
- `/health` returns `200`
- register/login/me/refresh/logout still work over HTTPS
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
