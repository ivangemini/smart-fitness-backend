# Stories OpenAI-compatible vision activation

Use this runbook only after the OpenAI-compatible managed-media source and strict worker-readiness fix have both been merged, deployed, and their exact merged SHAs have passed required CI.

The target remains fail closed. Keep Story/media uploads disabled until every gate below passes.

## Target production configuration

Start with uploads disabled:

```dotenv
SOCIAL_MEDIA_UPLOADS_ENABLED=false
SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=false

MEDIA_CLASSIFIER_PROVIDER=openai_compatible
MEDIA_OCR_PROVIDER=openai_compatible
MEDIA_CLASSIFIER_TIMEOUT_MS=8000
MEDIA_CLASSIFIER_MAX_ATTEMPTS=2
MEDIA_OCR_TIMEOUT_MS=8000
MEDIA_OCR_MAX_ATTEMPTS=2

SOCIAL_CONTENT_MODERATION_BASE_URL=https://<approved-openai-compatible-endpoint>/v1
SOCIAL_CONTENT_MODERATION_API_KEY=<production-secret>
SOCIAL_CONTENT_MODERATION_MODEL=<vision-capable-model>
```

The managed-media provider reuses the backend-only Social moderation endpoint/key/model. The selected model must accept image input. Do not print the key, commit it to Git, or expose it through a mobile/public capability response.

Amazon Rekognition credentials are not required when both media legs select `openai_compatible`.

## 1. Confirm deployed source

Record the exact deployed backend SHA before changing activation state. It must contain both:

- OpenAI-compatible media classifier/OCR support;
- strict `social:media-worker-readiness` exit behavior.

Do not use a locally modified or uncommitted checkout as activation evidence.

## 2. Validate and reload Caddy

The immutable public path must reach Garage `s3_web` on port `3902`, not the authenticated S3 API on `3900`.

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T caddy \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

docker compose --env-file .env.production -f docker-compose.prod.yml exec -T caddy \
  caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

If the bind-mounted configuration cannot be reloaded, recreate only Caddy through the documented production Compose path. Do not expose Garage ports publicly and do not make the private quarantine bucket public.

## 3. Prove immutable delivery

Run the production immutable-media smoke from the deployed backend container:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run immutable-media:smoke
```

This must pass before provider activation continues. A Garage `AccessDenied`/anonymous-access diagnostic on the public immutable path blocks activation and must be fixed at routing/website-serving level rather than by weakening private bucket access.

## 4. Prove the real vision provider

Run:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run openai-media:smoke
```

Require the bounded success evidence:

```json
{
  "schemaVersion": 1,
  "feature": "openai_compatible_media",
  "configured": true,
  "classifier": true,
  "ocr": true,
  "ready": true
}
```

Any configuration, classifier, OCR, timeout, malformed-response, or endpoint failure blocks activation. Do not replace a failing real-provider smoke with an in-memory provider.

## 5. Require strict worker readiness

Run:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run social:media-worker-readiness
```

The command must exit zero only when every required worker operation is actually ready. A manifest containing `configuration_required` or `temporarily_unavailable` is a failure even if JSON can be parsed.

## 6. Start and verify workers while uploads stay disabled

Start the existing social-media worker profile through production Compose. Verify both continuous moderation and delivery workers stay healthy and do not immediately exit with a not-ready/provider failure.

Do not enable uploads merely because containers are running. Storage smoke, vision smoke and strict readiness must already be green on the same deployed source/configuration.

## 7. Verify capability state

Check the production capability endpoint through the normal authenticated/public application path. Managed media must report configured/ready as expected for the deployed runtime. The provider endpoint, model name and secret must not appear in the capability payload.

## 8. Enable uploads last

Only after all previous gates pass, set:

```dotenv
SOCIAL_MEDIA_UPLOADS_ENABLED=true
```

Apply the production configuration through the normal deployment path and re-check API health, worker health and managed-media capability state.

## 9. Controlled iPhone Story proof

Use one controlled real-device account and one safe synthetic/ordinary fitness image.

Expected lifecycle:

`upload → private quarantine → normalize → OpenAI-compatible classifier + OCR → semantic OCR text moderation → deterministic media policy → immutable public delivery → asset approved → user taps Publish Story`

Verify:

- the original quarantine object is never anonymously readable;
- an approved asset receives only the immutable public descriptor;
- provider failure cannot auto-approve an asset;
- the Story is not published automatically before the user taps Publish;
- reject/review outcomes remain private;
- no API key, provider payload, private object key or presigned URL leaks to the mobile client.

## Rollback

If any provider/storage/worker regression appears after enabling uploads:

1. immediately set `SOCIAL_MEDIA_UPLOADS_ENABLED=false`;
2. keep existing private and immutable objects intact for the normal domain-owned lifecycle;
3. stop or restart workers only through the documented Compose path as needed;
4. preserve failure evidence without logging provider payloads or secrets;
5. do not mutate media state rows directly in PostgreSQL;
6. do not weaken Garage bucket permissions as a workaround.

Re-enable only after the failing gate passes again on the exact deployed configuration.
