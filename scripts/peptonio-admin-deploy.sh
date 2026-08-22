#!/usr/bin/env bash
set -euo pipefail

readonly REPO_DIR=/root/smart-fitness-backend
readonly LOCK_FILE=/var/lock/peptonio-admin-deploy.lock
readonly ENV_FILE="$REPO_DIR/.env.production"
readonly COMPOSE_FILE="$REPO_DIR/docker-compose.prod.yml"
readonly SERVICE=admin-console
readonly IMAGE_REF=smart-fitness-backend-admin-console
readonly ADMIN_URL=https://admin.peptonio.com/login
readonly API_URL=https://api.peptonio.com/health
readonly DRY_RUN_FLAG=${PEPTONIO_ADMIN_DEPLOY_DRY_RUN:-0}

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <40-char commit sha>" >&2
  exit 64
fi

if [[ ! $1 =~ ^[0-9A-Fa-f]{40}$ ]]; then
  echo "Invalid commit SHA: expected 40 hexadecimal characters" >&2
  exit 64
fi

sha_arg="${1,,}"

log() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

die() {
  log "ERROR: $*"
  exit 1
}

compose() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

wait_for_healthy() {
  local container_id=$1
  local timeout_seconds=${2:-180}
  local deadline=$((SECONDS + timeout_seconds))
  local health status

  while (( SECONDS < deadline )); do
    status=$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || echo unknown)
    health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_id" 2>/dev/null || echo unknown)
    if [[ $status == running && $health == healthy ]]; then
      return 0
    fi
    if [[ $status == exited || $status == dead || $health == unhealthy ]]; then
      return 1
    fi
    sleep 3
  done

  return 1
}

smoke_http_code() {
  local url=$1
  curl --connect-timeout 5 --max-time 15 -sS -o /dev/null -w '%{http_code}' "$url"
}

previous_head=''
previous_container_id=''
previous_image_id=''
rollback_tag=''
rollback_ready=0

restore_checkout() {
  local target_sha=$1

  git -C "$REPO_DIR" switch --detach "$target_sha" >/dev/null 2>&1 || return 1
  [[ $(git -C "$REPO_DIR" rev-parse HEAD) == "$target_sha" ]] || return 1
  [[ -z $(git -C "$REPO_DIR" status --short) ]] || return 1
}

rollback() {
  local exit_code=$1
  trap - ERR
  set +e
  log "Rolling back to previous admin-console image and checkout"

  if [[ -n $previous_image_id ]]; then
    docker image tag "$previous_image_id" "$IMAGE_REF:latest" >/dev/null 2>&1
  fi

  if [[ -n $previous_head ]]; then
    if ! restore_checkout "$previous_head"; then
      log "Rollback checkout verification failed for $previous_head"
      exit_code=1
    fi
  fi

  compose up -d --no-deps --force-recreate "$SERVICE" >/dev/null 2>&1
  local rollback_container_id
  rollback_container_id=$(compose ps -q "$SERVICE")

  if [[ -n $rollback_container_id ]]; then
    if wait_for_healthy "$rollback_container_id" 180; then
      log "Rollback healthy: container=$rollback_container_id"
    else
      log "Rollback container did not become healthy"
      exit_code=1
    fi
  else
    log "Rollback container ID unavailable"
    exit_code=1
  fi

  log "ROLLBACK_STATUS=restored"
  exit "$exit_code"
}

on_error() {
  local exit_code=$?
  local command=${BASH_COMMAND:-unknown}
  log "Deploy command failed: $command"
  if (( rollback_ready == 1 )); then
    rollback "$exit_code"
  fi
  exit "$exit_code"
}

trap on_error ERR

exec 9>"$LOCK_FILE"
flock -n 9 || die "Another admin deploy is already running"

cd "$REPO_DIR"

[[ -f "$ENV_FILE" ]] || die "Missing $ENV_FILE"

git fetch --prune origin main >/dev/null
origin_main_sha=$(git rev-parse origin/main)
log "ORIGIN_MAIN_SHA=$origin_main_sha"

current_head=$(git rev-parse HEAD)
if [[ -n $(git status --short) ]]; then
  die "Production working tree is not clean"
fi

if ! git cat-file -e "${sha_arg}^{commit}"; then
  die "Target commit is not available after fetch: $sha_arg"
fi

if ! git merge-base --is-ancestor "$sha_arg" origin/main; then
  die "Target commit is not an ancestor of origin/main: $sha_arg"
fi

previous_head=$current_head
previous_container_id=$(compose ps -q "$SERVICE")
[[ -n $previous_container_id ]] || die "Could not find running admin-console container"
previous_image_id=$(docker inspect -f '{{.Image}}' "$previous_container_id")
[[ -n $previous_image_id ]] || die "Could not determine current admin-console image"
rollback_tag="$IMAGE_REF:rollback-$(date -u +%Y%m%dT%H%M%SZ)-${previous_head:0:12}"

log "PREVIOUS_HEAD=$previous_head"
log "PREVIOUS_CONTAINER_ID=$previous_container_id"
log "PREVIOUS_IMAGE_ID=$previous_image_id"
log "ROLLBACK_TAG=$rollback_tag"

rollback_ready=1

git switch --detach "$sha_arg" >/dev/null

if [[ $(git rev-parse HEAD) != "$sha_arg" ]]; then
  die "Checkout HEAD does not match target SHA"
fi

if [[ -n $(git status --short) ]]; then
  die "Checkout is not clean after switch"
fi

compose config >/dev/null

if [[ "$DRY_RUN_FLAG" != "0" && -n "$DRY_RUN_FLAG" ]]; then
  if ! restore_checkout "$previous_head"; then
    die "Dry-run could not restore previous checkout"
  fi
  rollback_ready=0
  log "DRY_RUN_OK=1"
  log "TARGET_SHA=$sha_arg"
  exit 0
fi

docker image tag "$previous_image_id" "$rollback_tag"

compose build "$SERVICE"
compose up -d --no-deps --force-recreate "$SERVICE"

new_container_id=$(compose ps -q "$SERVICE")
[[ -n $new_container_id ]] || die "Could not determine new admin-console container ID"
new_image_id=$(docker inspect -f '{{.Image}}' "$new_container_id")

if ! wait_for_healthy "$new_container_id" 180; then
  die "Admin console did not become healthy"
fi

admin_code=$(smoke_http_code "$ADMIN_URL")
api_code=$(smoke_http_code "$API_URL")

if [[ $admin_code != 200 || $api_code != 200 ]]; then
  die "Smoke failed: admin=$admin_code api=$api_code"
fi

if [[ $(docker inspect -f '{{.State.Health.Status}}' "$new_container_id") != healthy ]]; then
  die "Container health check is not healthy"
fi

rollback_ready=0
log "DEPLOYED_SHA=$sha_arg"
log "IMAGE_ID=$new_image_id"
log "CONTAINER_ID=$new_container_id"
log "HEALTH=healthy"
log "SMOKE_ADMIN=$admin_code"
log "SMOKE_API=$api_code"
log "ROLLBACK_TAG=$rollback_tag"
