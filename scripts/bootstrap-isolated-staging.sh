#!/usr/bin/env bash
set -euo pipefail

PROJECT_NAME="smart-fitness-staging"
COMPOSE_FILE="deploy/docker-compose.staging.yml"
ENV_FILE="${SMART_FITNESS_STAGING_ENV_FILE:-${HOME}/.smart-fitness/staging.env}"
HOST_PORT="${STAGING_HOST_PORT:-3100}"
REPO_ROOT="$(pwd -P)"

fail() {
  printf 'staging bootstrap failed: %s\n' "$1" >&2
  exit 1
}

command -v docker >/dev/null 2>&1 || fail "docker is unavailable"
docker compose version >/dev/null 2>&1 || fail "docker compose is unavailable"
command -v openssl >/dev/null 2>&1 || fail "openssl is unavailable"
command -v curl >/dev/null 2>&1 || fail "curl is unavailable"
command -v node >/dev/null 2>&1 || fail "node is unavailable"

[[ -f "$COMPOSE_FILE" ]] || fail "run from the repository root"
[[ "$PROJECT_NAME" == "smart-fitness-staging" ]] || fail "unexpected Compose project"
[[ "$HOST_PORT" =~ ^[0-9]+$ ]] || fail "STAGING_HOST_PORT must be numeric"
[[ "$ENV_FILE" == /* ]] || fail "staging env path must be absolute"

ENV_BASENAME="$(basename "$ENV_FILE")"
case "$ENV_BASENAME" in
  .env.production|.env.production.*)
    fail "staging env path must not target production env"
    ;;
esac

ENV_DIR="$(dirname "$ENV_FILE")"
mkdir -p "$ENV_DIR"
chmod 700 "$ENV_DIR"
ENV_DIR_REAL="$(cd "$ENV_DIR" && pwd -P)"
ENV_FILE="${ENV_DIR_REAL}/${ENV_BASENAME}"
[[ "$ENV_FILE" != "$REPO_ROOT" && "$ENV_FILE" != "$REPO_ROOT/"* ]] || fail "staging env must live outside the repository"

npm run staging:config-check

if [[ ! -f "$ENV_FILE" ]]; then
  umask 077
  POSTGRES_PASSWORD="$(openssl rand -hex 32)"
  AUTH_ACCESS_TOKEN_SECRET="$(openssl rand -hex 48)"
  AUTH_REFRESH_TOKEN_SECRET="$(openssl rand -hex 48)"

  cat >"$ENV_FILE" <<EOF
STAGING_HOST_PORT=${HOST_PORT}
POSTGRES_DB=smart_fitness_staging
POSTGRES_USER=smart_fitness_staging
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
AUTH_ACCESS_TOKEN_SECRET=${AUTH_ACCESS_TOKEN_SECRET}
AUTH_REFRESH_TOKEN_SECRET=${AUTH_REFRESH_TOKEN_SECRET}
AUTH_ISSUER=smart-fitness-staging
AUTH_AUDIENCE=smart-fitness-staging
CORS_ALLOWLIST=http://127.0.0.1:8081
LOG_LEVEL=info
LAB_PROCESSING_ENABLED=false
LAB_EXTRACTION_PROVIDER=unavailable
LAB_GEMINI_API_KEY=
LAB_GEMINI_MODEL=
LAB_GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
LAB_GEMINI_TIMEOUT_MS=45000
PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable
PRIVATE_OBJECT_STORAGE_ENDPOINT_URL=
PRIVATE_OBJECT_STORAGE_REGION=
PRIVATE_OBJECT_STORAGE_BUCKET=
PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID=
PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY=
PRIVATE_OBJECT_STORAGE_TIMEOUT_MS=10000
EOF
  unset POSTGRES_PASSWORD AUTH_ACCESS_TOKEN_SECRET AUTH_REFRESH_TOKEN_SECRET
fi

chmod 600 "$ENV_FILE"

grep -q '^LAB_PROCESSING_ENABLED=false$' "$ENV_FILE" || fail "initial bootstrap requires LAB_PROCESSING_ENABLED=false"
grep -q '^LAB_EXTRACTION_PROVIDER=unavailable$' "$ENV_FILE" || fail "initial bootstrap requires LAB_EXTRACTION_PROVIDER=unavailable"
grep -q '^PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable$' "$ENV_FILE" || fail "initial bootstrap requires PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable"
if grep -Eq '(^|/)(\.env\.production|smart_fitness_backend)(/|$)' "$ENV_FILE"; then
  fail "staging env appears to reference production configuration"
fi

docker compose \
  -p "$PROJECT_NAME" \
  --env-file "$ENV_FILE" \
  -f "$COMPOSE_FILE" \
  up -d --build

docker compose \
  -p "$PROJECT_NAME" \
  --env-file "$ENV_FILE" \
  -f "$COMPOSE_FILE" \
  ps

HEALTH_URL="http://127.0.0.1:${HOST_PORT}/health"
HEALTH_READY=false
for _ in $(seq 1 30); do
  if curl --fail --silent --show-error "$HEALTH_URL" >/dev/null; then
    HEALTH_READY=true
    break
  fi
  sleep 2
done

[[ "$HEALTH_READY" == "true" ]] || fail "staging health check did not become ready"

READINESS_JSON="$(
  docker compose \
    -p "$PROJECT_NAME" \
    --env-file "$ENV_FILE" \
    -f "$COMPOSE_FILE" \
    exec -T backend node dist/scripts/lab-processing-readiness.js
)"

node --input-type=module -e '
  const manifest = JSON.parse(process.argv[1]);
  const expected = {
    schemaVersion: 1,
    feature: "labs_processing",
    enabled: false,
    storageReady: false,
    extractionReady: false,
    interpretationEnabled: false,
    ready: false,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (manifest[key] !== value) {
      process.stderr.write(`unexpected Labs readiness ${key}: ${String(manifest[key])}\n`);
      process.exit(1);
    }
  }
' "$READINESS_JSON" || fail "Labs readiness is not fail-closed"

printf 'staging Labs readiness OK: enabled=false storageReady=false extractionReady=false interpretationEnabled=false ready=false\n'
printf 'staging bootstrap OK: project=%s health=%s env=%s\n' "$PROJECT_NAME" "$HEALTH_URL" "$ENV_FILE"
