#!/usr/bin/env bash
set -euo pipefail

PROJECT_NAME="smart-fitness-staging"
COMPOSE_FILE="deploy/docker-compose.staging.yml"
ENV_FILE="${SMART_FITNESS_STAGING_ENV_FILE:-${HOME}/.smart-fitness/staging.env}"
REPO_ROOT="$(pwd -P)"

fail() {
  printf 'staging Labs evidence failed: %s\n' "$1" >&2
  exit 1
}

command -v docker >/dev/null 2>&1 || fail "docker is unavailable"
docker compose version >/dev/null 2>&1 || fail "docker compose is unavailable"
command -v node >/dev/null 2>&1 || fail "node is unavailable"

[[ -f "$COMPOSE_FILE" ]] || fail "run from the repository root"
[[ "$ENV_FILE" == /* ]] || fail "staging env path must be absolute"
[[ -f "$ENV_FILE" ]] || fail "dedicated staging env file is missing"

ENV_BASENAME="$(basename "$ENV_FILE")"
case "$ENV_BASENAME" in
  .env.production|.env.production.*)
    fail "staging env path must not target production env"
    ;;
esac

ENV_DIR_REAL="$(cd "$(dirname "$ENV_FILE")" && pwd -P)"
ENV_FILE="${ENV_DIR_REAL}/${ENV_BASENAME}"
[[ "$ENV_FILE" != "$REPO_ROOT" && "$ENV_FILE" != "$REPO_ROOT/"* ]] || fail "staging env must live outside the repository"

FILE_MODE="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%Lp' "$ENV_FILE" 2>/dev/null || true)"
[[ "$FILE_MODE" == "600" ]] || fail "staging env must have mode 0600"

grep -q '^LAB_PROCESSING_ENABLED=true$' "$ENV_FILE" || fail "LAB_PROCESSING_ENABLED must be true"
grep -q '^LAB_EXTRACTION_PROVIDER=gemini$' "$ENV_FILE" || fail "LAB_EXTRACTION_PROVIDER must be gemini"
grep -q '^PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible$' "$ENV_FILE" || fail "PRIVATE_OBJECT_STORAGE_PROVIDER must be s3_compatible"

for key in \
  LAB_GEMINI_API_KEY \
  LAB_GEMINI_MODEL \
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL \
  PRIVATE_OBJECT_STORAGE_REGION \
  PRIVATE_OBJECT_STORAGE_BUCKET \
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID \
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY; do
  grep -Eq "^${key}=.+$" "$ENV_FILE" || fail "${key} must be configured in the staging-only env"
done

npm run staging:config-check >/dev/null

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
    enabled: true,
    storageReady: true,
    extractionReady: true,
    interpretationEnabled: false,
    ready: true,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (manifest[key] !== value) process.exit(1);
  }
' "$READINESS_JSON" || fail "Labs processing readiness is not safe and ready"

printf 'staging Labs readiness OK: enabled=true storageReady=true extractionReady=true interpretationEnabled=false ready=true\n'
printf 'running exactly one bounded Labs processing worker pass\n'

WORKER_JSON="$(
  docker compose \
    -p "$PROJECT_NAME" \
    --env-file "$ENV_FILE" \
    -f "$COMPOSE_FILE" \
    exec -T backend node dist/scripts/lab-processing-worker.js
)"

node --input-type=module -e '
  const summary = JSON.parse(process.argv[1]);
  if (
    summary.workerSchemaVersion !== 1 ||
    summary.worker !== "labs_processing" ||
    typeof summary.processed !== "boolean"
  ) process.exit(1);
  if (summary.processed && !["succeeded", "failed"].includes(summary.status)) process.exit(1);
  process.stdout.write(
    `staging Labs worker OK: processed=${String(summary.processed)}${summary.processed ? ` status=${summary.status}` : ""}\n`,
  );
' "$WORKER_JSON" || fail "Labs worker did not return a privacy-safe bounded summary"

printf 'staging Labs evidence pass complete: project=%s\n' "$PROJECT_NAME"
