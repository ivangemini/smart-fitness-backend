# Stories Production Activation

## Goal

Make the existing mobile Stories authoring flow usable in production without weakening the managed-media lifecycle. A Story image may be attached only after the media asset reaches `approved` and has an immutable public descriptor.

## Current production checkpoint — 2026-08-25

For deployed backend SHA `aaa06cee55bff02b20ab0897caeaf37e2bb19fe4`, the supplied evidence confirms:

- backend health passes and API version is `1.0.0`;
- `storage.peptonio.com` DNS, IPv4/IPv6 HTTPS and TLS pass;
- Garage is healthy and layout version 1 is applied;
- `smart-fitness-private` exists and its backend key is read/write only;
- private-storage presigned `PUT`, `HEAD`, `GET` and `DELETE` smoke passes;
- Garage has no directly published ports;
- the private bucket has website hosting disabled;
- no secret leak was detected.

This proves the private quarantine leg. Labs Gemini is unrelated to Stories.

## Source package added by PR #350

The Stories production package adds:

- complete managed-media env forwarding in `docker-compose.prod.yml`;
- a dedicated explicit `SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED` production mode;
- manual-review-aware provider capability and worker readiness reporting;
- moderation-worker startup with unavailable classifier/OCR when manual review is enabled;
- delivery support for `manualReviewDecision=allow`;
- a separate Garage website listener on internal port `3902`;
- Caddy public routing limited to `GET`/`HEAD /public/social-media/v1/*`;
- a separate public immutable-media bucket design;
- `npm run immutable-media:smoke`;
- profile-gated continuous moderation and delivery workers in production Compose.

All new switches stay fail-closed by default.

## Immediate launch mode: manual review

This is the shortest supported production path. Amazon Rekognition is not required for the first working Story publication.

Set:

```dotenv
SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=true
MEDIA_CLASSIFIER_PROVIDER=unavailable
MEDIA_OCR_PROVIDER=unavailable
```

With this composition the moderation worker still:

1. reads the authoritative quarantined upload;
2. validates and normalizes it to the private moderation master;
3. invokes the unavailable adapters in a bounded way;
4. records the provider-unavailable outcome;
5. transitions the asset to `review_required`.

Nothing is auto-approved. An operator must explicitly approve the exact review item. After approval, the delivery worker creates immutable public derivatives and only then transitions the asset to `approved` with a public descriptor.

## Garage immutable public delivery

Use the existing Garage node with a separate public bucket. Never enable website access on `smart-fitness-private`.

The production topology is:

- authenticated S3 API: Garage internal `3900`, externally terminated by Caddy at `https://storage.peptonio.com`;
- public immutable website listener: Garage internal `3902` only;
- Caddy forwards only `GET`/`HEAD /public/social-media/v1/*` to `3902`;
- all other storage-host traffic stays on authenticated S3 API `3900`;
- `storage.peptonio.com` maps through Garage website routing to bucket alias `storage`;
- alias `storage` belongs only to the dedicated public-media bucket.

Garage's S3 API does not provide anonymous object access. If a public immutable-media request returns the Garage error `Garage does not support anonymous access yet`, treat that as evidence that the request reached the authenticated S3 API on `3900` instead of the website listener on `3902`. Do not weaken bucket permissions. Validate/reload Caddy and verify website routing instead.

### One-time public bucket setup

From the repository deployment directory on the production host:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml --profile private-storage exec garage \
  garage bucket create smart-fitness-public
docker compose --env-file .env.production -f docker-compose.prod.yml --profile private-storage exec garage \
  garage bucket alias smart-fitness-public storage
docker compose --env-file .env.production -f docker-compose.prod.yml --profile private-storage exec garage \
  garage key create smart-fitness-media-delivery
```

Store the generated key ID/secret directly in `.env.production` or the approved production secret store without printing them in chat, logs, Git or screenshots.

Grant the delivery key only read/write permission to the public bucket and enable website access only there:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml --profile private-storage exec garage \
  garage bucket allow --read --write --key <MEDIA_DELIVERY_KEY_ID> smart-fitness-public
docker compose --env-file .env.production -f docker-compose.prod.yml --profile private-storage exec garage \
  garage bucket website --allow smart-fitness-public
```

Verify again that the private bucket still has website access disabled.

### Production immutable-delivery env

```dotenv
IMMUTABLE_MEDIA_DELIVERY_PROVIDER=s3_compatible
IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL=https://storage.peptonio.com
IMMUTABLE_MEDIA_DELIVERY_REGION=garage
IMMUTABLE_MEDIA_DELIVERY_BUCKET=smart-fitness-public
IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL=https://storage.peptonio.com
IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID=<production secret>
IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY=<production secret>
```

Retain the already-working private storage configuration for `smart-fitness-private`.

## Activation sequence

Do these steps in order.

### 1. Deploy exact green source

Merge the production source only after all required CI checks pass. On the VPS, fetch the exact merged SHA and verify `git rev-parse HEAD` before deployment.

### 2. Keep uploads disabled while configuring delivery

Keep:

```dotenv
SOCIAL_MEDIA_UPLOADS_ENABLED=false
SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=true
MEDIA_CLASSIFIER_PROVIDER=unavailable
MEDIA_OCR_PROVIDER=unavailable
```

Configure the public Garage bucket and immutable delivery values above.

### 3. Render and validate production configuration

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config >/dev/null
npm ci
npm run build
node --input-type=module -e "import('./dist/config/env.js').then(({ loadEnv }) => { loadEnv(process.env); console.log('env ok') })"
```

When validating through the host shell, load `.env.production` into the process without echoing values, or run validation inside the composed backend container after rebuild.

### 4. Deploy API/Garage/Caddy with uploads still disabled

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  --profile private-storage up -d --build
```

The production Caddyfile is bind-mounted. Updating the file on disk does not by itself prove that the running Caddy process has loaded the new routing. Validate and reload it explicitly after a source update:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T caddy \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

docker compose --env-file .env.production -f docker-compose.prod.yml exec -T caddy \
  caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Alternatively, a deliberate forced recreation of the Caddy service is acceptable if that is the normal production procedure. Do not expose Garage ports directly as a workaround.

Verify `/health`, the exact deployed SHA/version evidence used by the normal deployment procedure, Garage health and private-storage smoke.

### 5. Prove public immutable delivery

Run the smoke with the production env inside the backend image/container:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run immutable-media:smoke
```

Require JSON with `"ready":true`. The probe writes a bounded synthetic immutable object, verifies metadata, verifies anonymous HTTPS read and immutable cache headers, then deletes the object and verifies cleanup.

If the public read fails with Garage's anonymous-S3-API error, do not change bucket ACLs or make the private bucket public. Confirm that:

1. `[s3_web]` is present in the effective Garage config and listens on internal `3902`;
2. `smart-fitness-public` has website access enabled;
3. the global alias `storage` belongs to `smart-fitness-public`;
4. the running Caddy config contains the `GET`/`HEAD /public/social-media/v1/* -> garage:3902` route;
5. Caddy was explicitly reloaded or recreated after that route was deployed.

Then rerun the immutable-media smoke.

### 6. Verify worker readiness for manual review

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run social:media-worker-readiness
```

Require both a zero exit status and a manifest in which every required operation reports `ready=true` / `state=ready`. A successfully parsed manifest that reports `configuration_required` or `temporarily_unavailable` is not a production readiness pass.

For manual mode, moderation readiness depends on private storage rather than automatic classifier/OCR readiness. Delivery still requires private storage plus immutable delivery.

### 7. Start continuous media workers

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  --profile private-storage --profile social-media-workers up -d
```

Verify both `social-media-moderation-worker` and `social-media-delivery-worker` stay running. Do not expose their container ports publicly.

### 8. Enable uploads

Only after the previous gates pass, set:

```dotenv
SOCIAL_MEDIA_UPLOADS_ENABLED=true
```

Re-render production Compose and restart backend plus media workers:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config >/dev/null
docker compose --env-file .env.production -f docker-compose.prod.yml \
  --profile private-storage --profile social-media-workers up -d
```

Verify `GET https://api.peptonio.com/v1/capabilities` reports the managed-media product path available. Do not require direct classifier/OCR provider readiness in manual-review mode.

## First real Story publication

1. In the iPhone app, open Stories and choose/take an image.
2. Wait for upload processing. In manual mode it should settle on `review_required`.
3. On the production host, list bounded review candidates:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run social:media-review -- list --limit 100
```

4. Identify the exact newly-created `story_image` using its asset ID and creation time. If the target is ambiguous, do not approve anything; create a fresh known test upload or otherwise disambiguate first.
5. Approve that exact asset using its returned state version:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run social:media-review -- decide \
  --asset-id <EXACT_ASSET_ID> \
  --expected-state-version <EXACT_STATE_VERSION> \
  --action approve \
  --operator-id production-owner \
  --reason no_policy_violation
```

6. The continuous delivery worker should consume the manually approved asset and move it to `approved` with an immutable public descriptor.
7. In the app tap **Refresh status** if the authoring screen is still open. Once the asset is `approved`, **Publish Story** becomes enabled.
8. Publish the Story.
9. Verify it opens from another eligible session/account, then verify view marking and deletion.

Never update `social_media_assets` state manually in PostgreSQL. Use the operator review service so state versions and audit rows remain correct.

## Automatic moderation upgrade

When production AWS credentials are available, configure the existing Rekognition integration:

```dotenv
SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=false
MEDIA_CLASSIFIER_PROVIDER=amazon_rekognition
MEDIA_OCR_PROVIDER=amazon_rekognition
AMAZON_REKOGNITION_REGION=<supported region>
AMAZON_REKOGNITION_ACCESS_KEY_ID=<secret>
AMAZON_REKOGNITION_SECRET_ACCESS_KEY=<secret>
AMAZON_REKOGNITION_SESSION_TOKEN=<optional secret>
```

Run production configuration validation, real Rekognition smoke and worker readiness before restarting the media workers. Do not turn manual review off unless both automatic providers are configured and ready.

## Rollback

If any Story activation step fails:

1. set `SOCIAL_MEDIA_UPLOADS_ENABLED=false`;
2. restart backend so no new uploads are admitted;
3. keep private data and audit records intact;
4. stop the `social-media-workers` profile if it is contributing to the incident;
5. if public delivery is implicated, disable website access on `smart-fitness-public` only; do not alter `smart-fitness-private`;
6. return to the last exact green backend SHA if the defect is source-related;
7. repeat private storage, immutable delivery, readiness and synthetic evidence before re-enabling uploads.

## Unrelated blockers

`LAB_GEMINI_MODEL` and Labs processing readiness do not block Stories. Off-host Garage recovery remains an infrastructure durability risk and should be closed independently, but it is not required for the first bounded Story runtime smoke.
