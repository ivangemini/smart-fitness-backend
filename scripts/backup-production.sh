#!/usr/bin/env sh
set -eu

if [ ! -f .env.production ]; then
  echo "Missing .env.production" >&2
  exit 1
fi

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
export BACKUP_PASSPHRASE
mkdir -p /srv/backups/smart-fitness-backend

backup_name="postgres-$(date -u +%Y%m%dT%H%M%SZ).sql.gz.enc"

BACKUP_PASSPHRASE="$BACKUP_PASSPHRASE" \
  docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -out "/srv/backups/smart-fitness-backend/$backup_name" -pass env:BACKUP_PASSPHRASE

echo "/srv/backups/smart-fitness-backend/$backup_name"
