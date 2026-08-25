# Stories Automatic Rekognition Activation

## Goal

Enable the existing managed-media pipeline to approve eligible Story images automatically through Amazon Rekognition, without an operator review step. This does not auto-publish a Story: the mobile author still explicitly submits the Story after its media asset reaches `approved`.

## Shared post and Story media path

Stories do **not** use a separate image-moderation subsystem from workout posts. `workout_post_image` and `story_image` are admitted through the same `/v1/social/media/uploads` API, use the same private quarantine and image validation/normalization path, and are consumed by the same `SocialMediaModerationWorker`.

`MEDIA_CLASSIFIER_PROVIDER`, `MEDIA_OCR_PROVIDER` and their provider credentials are therefore global managed-media runtime settings. There is no separate Story Rekognition key or Story-only classifier configuration. When automatic managed-media moderation is correctly configured, eligible workout-post images and Story images use the same classifier/OCR provider path and fail-closed behavior.

This is distinct from post caption/comment/profile text moderation: text-only social moderation has its own enforcement setting. Do not infer that semantic image moderation is active merely because post captions are already being checked.

## Required source behavior

Automatic mode uses the existing production providers:

- classifier: Amazon Rekognition `DetectModerationLabels`;
- OCR: Amazon Rekognition `DetectText`;
- the normalized JPEG bytes are sent directly to Rekognition;
- AWS does not need access to the Garage private or public buckets;
- provider failure, timeout, invalid output or policy ambiguity must fail closed rather than auto-allow.

The bounded production proof command is:

```bash
npm run rekognition:smoke
```

It generates a synthetic 80 x 80 JPEG, invokes both configured Rekognition operations, emits only boolean/stage evidence and exits non-zero unless both calls complete successfully. It must not print credentials, region, endpoints, model responses, image bytes or provider payloads.

## Least-privilege AWS identity

Use a dedicated production identity for Peptonio managed-media moderation. Do not attach broad Rekognition, S3 or administrator policies when the two required operations can be granted directly.

Minimal identity policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "rekognition:DetectModerationLabels",
        "rekognition:DetectText"
      ],
      "Resource": "*"
    }
  ]
}
```

No AWS S3 permission is required by this source path because images are supplied as request bytes. Keep the AWS identity separate from Garage credentials.

Prefer short-lived credentials when the deployment environment can rotate them safely. The current runtime accepts an access key ID, secret access key and optional session token. Never place these values in Git, CI output, PRs, screenshots or mobile configuration.

## Production environment

Keep uploads disabled while proving providers:

```dotenv
SOCIAL_MEDIA_UPLOADS_ENABLED=false
SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=false
MEDIA_CLASSIFIER_PROVIDER=amazon_rekognition
MEDIA_OCR_PROVIDER=amazon_rekognition
AMAZON_REKOGNITION_REGION=eu-central-1
AMAZON_REKOGNITION_ACCESS_KEY_ID=<production secret>
AMAZON_REKOGNITION_SECRET_ACCESS_KEY=<production secret>
AMAZON_REKOGNITION_SESSION_TOKEN=<optional production secret>
MEDIA_CLASSIFIER_TIMEOUT_MS=8000
MEDIA_CLASSIFIER_MAX_ATTEMPTS=2
MEDIA_OCR_TIMEOUT_MS=8000
MEDIA_OCR_MAX_ATTEMPTS=2
```

`eu-central-1` is supported by the current source. If production already has an intentionally selected supported Rekognition region, keep that reviewed region rather than migrating solely for this rollout.

Private Garage storage and immutable public delivery must also be fully configured and smoke-tested according to `stories-production-activation.md`.

## Activation gates

Do not enable uploads until every gate below passes on the exact deployed green SHA.

### 1. Validate production configuration

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config >/dev/null
```

Build/redeploy the exact merged backend SHA with uploads still disabled, then verify API and Garage health.

### 2. Prove private storage

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run private-storage:smoke
```

Require success.

### 3. Prove immutable delivery

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run immutable-media:smoke
```

Require `"ready":true`.

### 4. Prove Rekognition

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run rekognition:smoke
```

Require exactly a successful bounded result with:

```json
{
  "schemaVersion": 1,
  "feature": "amazon_rekognition",
  "configured": true,
  "classifier": true,
  "ocr": true,
  "ready": true
}
```

A `failureStage` of `configuration`, `classifier` or `ocr` blocks automatic mode. Do not compensate by weakening policy or auto-approving the asset.

### 5. Verify worker readiness

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend \
  npm run social:media-worker-readiness
```

Automatic mode requires private storage, classifier, OCR and immutable delivery to be configured and ready for their dependent operations.

### 6. Start continuous workers

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  --profile private-storage --profile social-media-workers up -d
```

Verify the moderation and delivery workers remain running without restart loops.

### 7. Enable uploads

Only after all previous gates pass:

```dotenv
SOCIAL_MEDIA_UPLOADS_ENABLED=true
SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=false
```

Re-render Compose and restart the backend plus media workers. Verify `/health` and `/v1/capabilities` report the managed-media path available.

## Real Story evidence

Use one owner-controlled image from the iPhone app.

Expected automatic lifecycle:

```text
signed upload
-> private quarantine
-> image validation/normalization
-> DetectModerationLabels + DetectText
-> media moderation decision=allow
-> immutable derivative delivery
-> asset state=approved + public descriptor
-> mobile Publish Story
```

For an eligible image, `social:media-review list` must not be required to make the asset publishable. If the image reaches `review_required`, record the bounded reason and treat that as a moderation outcome, not as an automatic-mode infrastructure success.

The author still explicitly taps **Publish Story** in the app. Automatic moderation must never create or publish a Story on behalf of the user without that product action.

## Provider outage behavior

If Rekognition becomes unavailable after activation:

1. never auto-allow on provider error;
2. preserve media state and bounded retry semantics;
3. if the incident is sustained, set `SOCIAL_MEDIA_UPLOADS_ENABLED=false` to stop new media admission;
4. keep Garage private data and audit rows intact;
5. manual-review mode may be enabled later only as an explicit operational choice, not as a silent fallback.

## Rollback

To roll back automatic activation:

1. set `SOCIAL_MEDIA_UPLOADS_ENABLED=false`;
2. restart backend;
3. stop the `social-media-workers` profile if worker behavior is implicated;
4. preserve all state/audit/private objects;
5. do not mutate media state directly in PostgreSQL;
6. keep `smart-fitness-private` non-public;
7. repeat storage, Rekognition and worker-readiness evidence before re-enabling.
