# Private object storage: Garage production runbook

Status: **prepared, not activated**.

This runbook provisions the production `s3_compatible` private object storage used by Labs documents and other managed private namespaces. The storage server is Garage, self-hosted on the production VPS, with TLS terminated by the existing Caddy service.

## Invariants

- Raw Labs documents remain private objects. Do not enable Garage website hosting and do not make the bucket public.
- Only TCP 80/443 are published by this Compose stack. Garage S3 (`3900`) is reachable only through Caddy; Garage RPC (`3901`) and admin HTTP (`3903`) are not published.
- The application storage endpoint is HTTPS. Use `https://storage.peptonio.com` in production, never `http://garage:3900` in application configuration.
- The backend key gets bucket `read` + `write` only. Do not grant `owner` unless a future operation explicitly requires bucket administration.
- `deploy/garage.toml` and `.env.production` contain secrets and remain outside Git.
- Keep `LAB_PROCESSING_ENABLED=false` until the storage smoke probe and Labs processing readiness checks pass.
- Single-node Garage uses `replication_factor=1`. This is not hardware redundancy or disaster recovery.

## Prepared repository wiring

- `docker-compose.prod.yml` defines Garage behind the opt-in Compose profile `private-storage`.
- `deploy/Caddyfile` exposes `STORAGE_DOMAIN` through HTTPS and proxies to Garage over the isolated `storage_internal` network.
- Caddy has a `caddy_external` network alias equal to `STORAGE_DOMAIN`. The backend therefore reaches the same HTTPS hostname and certificate from inside Docker without bypassing TLS or depending on public-IP hairpin routing.
- Garage data and metadata use fixed Docker volumes:
  - `smart_fitness_garage_data`
  - `smart_fitness_garage_meta`
- `deploy/garage.toml.example` is the non-secret single-node template.
- `npm run private-storage:smoke` exercises the production adapter with presigned PUT, HEAD, GET, and DELETE and leaves no smoke object behind after success.

## 1. Preconditions

Before touching the running production stack:

1. Verify the deployed checkout is clean and record the current commit SHA.
2. Verify current production health and `/version` before making changes.
3. Ensure the VPS has sufficient free disk for the intended Garage capacity plus database/log growth.
4. Ensure a recovery path exists for both Garage volumes. A backup stored only on the same VPS is not disaster recovery.
5. Create DNS `A`/`AAAA` for `storage.peptonio.com` pointing at the production VPS and wait until public resolution is correct.
6. Do not paste S3, Gemini, database, auth, or Garage secrets into chat, Git, issue comments, shell history, or logs.

## 2. Prepare the Garage config on the VPS

From the backend repository root:

```sh
cp deploy/garage.toml.example deploy/garage.toml
chmod 600 deploy/garage.toml
openssl rand -hex 32
```

Replace `REPLACE_WITH_64_HEX_CHAR_RPC_SECRET` in `deploy/garage.toml` with the generated 64-character hex value. Do not change `replication_factor=1` unless the topology is deliberately converted to a real multi-node Garage cluster.

The real config is ignored by Git. Confirm this before proceeding:

```sh
git status --short -- deploy/garage.toml
```

Expected: no tracked change.

## 3. Set non-secret deployment values

In `.env.production` set:

```dotenv
STORAGE_DOMAIN=storage.peptonio.com
GARAGE_IMAGE=dxflrs/garage:v2.3.0
GARAGE_CONFIG_PATH=./deploy/garage.toml
```

Keep these values unchanged at this stage:

```dotenv
LAB_PROCESSING_ENABLED=false
LAB_EXTRACTION_PROVIDER=unavailable
PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable
```

Validate Compose before starting the profile:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml config >/dev/null
```

## 4. Start and initialize Garage

Start only Garage first:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml up -d garage

docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml ps garage
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage status
```

Obtain the node ID in script-safe form:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage node id -q
```

Choose a Garage capacity **below actual available disk**, leaving operational headroom for PostgreSQL, Docker, logs, and upgrades. Then stage and inspect the single-node layout:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage layout assign -z production-vps -c <CAPACITY> <NODE_ID>
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage layout show
```

Apply the layout using the version shown by `layout show`. For a fresh cluster this is normally version `1`:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage layout apply --version 1
```

Re-run `garage status` and require the node to be healthy with an assigned role/capacity before continuing.

## 5. Create the private bucket and least-privilege backend key

Create the bucket and backend key:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage bucket create smart-fitness-private
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage key create smart-fitness-backend
```

Capture the generated **Key ID** and **Secret key** directly into the approved production secret location. Then grant object read/write access only:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T garage /garage bucket allow --read --write smart-fitness-private --key smart-fitness-backend
```

Do **not** run `bucket website --allow` and do **not** add `--owner`.

## 6. Bring up the HTTPS storage edge

Ensure `.env.production` contains `STORAGE_DOMAIN=storage.peptonio.com`, then recreate Caddy so the new hostname is loaded:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml up -d caddy
```

Verify that:

- public DNS resolves to the VPS;
- the certificate presented for `storage.peptonio.com` is valid;
- a request reaches the Garage S3 endpoint through Caddy;
- no host port `3900`, `3901`, `3902`, or `3903` is published.

A Garage S3 error response to an unauthenticated request is acceptable here; the important checks are TLS, routing, and absence of direct Garage ports.

## 7. Configure the backend storage provider, but keep Labs processing disabled

Write the Garage key directly into `.env.production`:

```dotenv
PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible
PRIVATE_OBJECT_STORAGE_ENDPOINT_URL=https://storage.peptonio.com
PRIVATE_OBJECT_STORAGE_REGION=garage
PRIVATE_OBJECT_STORAGE_BUCKET=smart-fitness-private
PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID=<GARAGE_KEY_ID>
PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY=<GARAGE_SECRET_KEY>
PRIVATE_OBJECT_STORAGE_TIMEOUT_MS=10000

LAB_PROCESSING_ENABLED=false
LAB_EXTRACTION_PROVIDER=unavailable
```

Rebuild/recreate the backend using the normal production deployment procedure. Do not enable Gemini/Labs in the same step.

## 8. Run the application-level S3 compatibility smoke probe

Run the probe from the rebuilt backend container:

```sh
docker compose --env-file .env.production --profile private-storage -f docker-compose.prod.yml exec -T backend npm run private-storage:smoke
```

The required result is a JSON line with `"outcome":"passed"` and operations:

- `presigned_put`
- `head`
- `get`
- `delete`

This test is intentionally stronger than checking Garage with an arbitrary S3 client: it uses the exact Smart Fitness SigV4 implementation, Labs namespace metadata, HTTPS hostname, Caddy routing, and runtime credentials.

If it fails, stop here. Keep `LAB_PROCESSING_ENABLED=false` and fix the storage path before proceeding.

## 9. Configure Gemini and enable Labs only after readiness passes

After storage succeeds, set the Gemini extraction values in `.env.production` while still keeping processing disabled, rebuild/recreate the backend if required, and run the existing Labs readiness command according to the Labs operations documentation.

Only after both storage and extraction readiness pass should production be switched to:

```dotenv
LAB_PROCESSING_ENABLED=true
LAB_EXTRACTION_PROVIDER=gemini
```

Do not enable `LAB_INTERPRETATION_ENABLED` as part of the storage cutover unless that feature has its own completed rollout gate.

## Backup and recovery requirement

Garage on one VPS is a single failure domain. The two volumes must be treated as one recovery unit:

- `smart_fitness_garage_meta`
- `smart_fitness_garage_data`

The metadata directory also receives Garage automatic metadata snapshots every six hours from the committed template. Those snapshots do not replace a backup of the object data.

Before real user documents are considered durable, configure an encrypted recovery copy or provider-level VPS snapshot that survives loss of the active Docker volumes/VPS. Test a restore procedure separately. Never claim that a same-host copy protects against VPS loss.

## Rollback

If storage activation causes application problems:

1. Set `LAB_PROCESSING_ENABLED=false` immediately.
2. Keep existing Garage volumes intact; do not delete buckets, keys, or volumes during incident rollback.
3. If no production path depends on private object storage yet, return `PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable` and recreate the backend.
4. Keep Caddy/Garage available while investigating if already-uploaded private objects must remain reachable to backend cleanup/processing tasks.
5. Use the exact pre-change backend commit for code rollback if required.
6. Never run `docker compose down -v` on production.

## Upgrade policy

Garage is pinned to `dxflrs/garage:v2.3.0`. Do not change the tag casually. Read the Garage release/migration notes, back up metadata/data, and perform a separate upgrade change with a rollback plan.
