# Provider Deployment Configuration Matrix

## Status

This document defines the staging and production configuration boundary for Smart Fitness provider integrations. Provider credentials, worker startup, and product capability switches are separate activation actions. Credentials alone do not enable uploads.

The canonical templates are `.env.example` for direct backend startup and `.env.production.example` for production Compose. Both keep product switches disabled by default.

## Environment targeting

Every operational command must name one explicit target environment: `staging` or `production`. Do not infer the target from a hostname, current directory, shell history, or credential presence. Never copy staging secrets into production.

## Managed Social media controls

| Configuration                        | Purpose                                                                                                    | Safe default |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------ |
| `SOCIAL_MEDIA_UPLOADS_ENABLED`       | Enables managed-media upload API surfaces                                                                  | `false`      |
| `SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED` | Allows an explicit operator-review production path when automatic classifier/OCR providers are unavailable | `false`      |
| `SOCIAL_MEDIA_WORKER_CONCURRENCY`    | Bounded worker concurrency                                                                                 | `2`          |

There are two supported production moderation compositions:

1. **Automatic moderation** — `SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=false`, with both `MEDIA_CLASSIFIER_PROVIDER=amazon_rekognition` and `MEDIA_OCR_PROVIDER=amazon_rekognition` fully configured.
2. **Manual review** — `SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=true`, where classifier and OCR may remain `unavailable`. The moderation worker still validates and normalizes the uploaded image, records provider-unavailable outcomes, and transitions the asset to `review_required`. An operator must then explicitly approve or reject it. Manual approval does not directly publish the original upload; the delivery worker still generates the immutable public derivatives before the asset becomes `approved`.

In both compositions, in-memory providers are forbidden in production. Manual review is not an auto-approve or moderation bypass.

## Private object storage

Required production fields:

- `PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible`
- `PRIVATE_OBJECT_STORAGE_ENDPOINT_URL`
- `PRIVATE_OBJECT_STORAGE_REGION`
- `PRIVATE_OBJECT_STORAGE_BUCKET`
- `PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID`
- `PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY`
- `PRIVATE_OBJECT_STORAGE_TIMEOUT_MS`

The private identity must not grant public-read access or unrelated bucket access. The endpoint must use HTTPS.

## Immutable public media delivery

Required production fields:

- `IMMUTABLE_MEDIA_DELIVERY_PROVIDER=s3_compatible`
- `IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL`
- `IMMUTABLE_MEDIA_DELIVERY_REGION`
- `IMMUTABLE_MEDIA_DELIVERY_BUCKET`
- `IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL`
- `IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID`
- `IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY`
- `IMMUTABLE_MEDIA_DELIVERY_TIMEOUT_MS`

Use a separate public-delivery bucket or namespace. The public base URL and delivery endpoint must use HTTPS. Do not make the private quarantine bucket public.

## Automatic media moderation

When automatic moderation is selected, configure:

- `MEDIA_CLASSIFIER_PROVIDER=amazon_rekognition`
- `MEDIA_CLASSIFIER_TIMEOUT_MS`
- `MEDIA_CLASSIFIER_MAX_ATTEMPTS`
- `MEDIA_OCR_PROVIDER=amazon_rekognition`
- `MEDIA_OCR_TIMEOUT_MS`
- `MEDIA_OCR_MAX_ATTEMPTS`
- `AMAZON_REKOGNITION_REGION`
- `AMAZON_REKOGNITION_ACCESS_KEY_ID`
- `AMAZON_REKOGNITION_SECRET_ACCESS_KEY`
- `AMAZON_REKOGNITION_SESSION_TOKEN` when short-lived credentials require it.

When manual review is explicitly enabled, `MEDIA_CLASSIFIER_PROVIDER=unavailable` and `MEDIA_OCR_PROVIDER=unavailable` are valid. If either provider is set to `amazon_rekognition`, the complete Rekognition runtime configuration is still required.

## Social text moderation

Text moderation remains independent from the image-review composition:

- `SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED`
- `SOCIAL_CONTENT_MODERATION_PROVIDER`
- `SOCIAL_CONTENT_MODERATION_BASE_URL`
- `SOCIAL_CONTENT_MODERATION_API_KEY`
- `SOCIAL_CONTENT_MODERATION_MODEL`
- `SOCIAL_CONTENT_MODERATION_TIMEOUT_MS`
- `SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS`

Keep enforcement disabled until its separate rollout gate passes.

## Existing optional providers

Food-provider settings remain independent:

- `FATSECRET_CLIENT_ID`
- `FATSECRET_CLIENT_SECRET`
- `FATSECRET_SCOPE`
- `FATSECRET_TOKEN_URL`
- `FATSECRET_API_BASE_URL`
- `OPEN_FOOD_FACTS_BASE_URL`
- `OPEN_FOOD_FACTS_USER_AGENT`
- `FOOD_PROVIDER_PRIMARY_TIMEOUT_MS`
- `FOOD_CACHE_ENABLED`

Coach settings remain independent:

- `COACH_MODEL_ENABLED`
- `COACH_MODEL_PROVIDER`
- `COACH_MODEL_BASE_URL`
- `COACH_MODEL_API_KEY`
- `COACH_MODEL_DEFAULT_MODEL`
- `COACH_NUTRITION_MODEL`
- `COACH_STRENGTH_MODEL`
- `COACH_COMBINED_MODEL`
- `COACH_MODEL_TIMEOUT_MS`
- `COACH_MODEL_MAX_OUTPUT_TOKENS`

## Password-reset delivery

The password-reset provider matrix is independent from Stories:

- `PASSWORD_RESET_DELIVERY_ENABLED`
- `PASSWORD_RESET_DELIVERY_PROVIDER`
- `PASSWORD_RESET_DELIVERY_API_KEY`
- `PASSWORD_RESET_FROM_ADDRESS`
- `PASSWORD_RESET_APP_LINK_BASE_URL`
- `PASSWORD_RESET_DELIVERY_TIMEOUT_MS`
- `PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS`

Keep `PASSWORD_RESET_DELIVERY_ENABLED=false` until its separate sender/link/device rollout is approved.

## Secret inventory

The following values must come from an approved secret store and must not appear in Git, logs, diagnostics, PR bodies, screenshots, or smoke output:

- database/authentication secrets;
- `FATSECRET_CLIENT_SECRET`;
- `COACH_MODEL_API_KEY`;
- `SOCIAL_CONTENT_MODERATION_API_KEY`;
- `PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID` and `PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY`;
- `IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID` and `IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY`;
- `AMAZON_REKOGNITION_ACCESS_KEY_ID`, `AMAZON_REKOGNITION_SECRET_ACCESS_KEY`, and `AMAZON_REKOGNITION_SESSION_TOKEN`;
- `PASSWORD_RESET_DELIVERY_API_KEY`.

Access-key identifiers are treated as confidential operational metadata even when a provider does not classify them as passwords.

## Production activation order for Stories

For the initial manual-review rollout:

1. target production explicitly and inject secrets without printing them;
2. verify private storage with `private-storage:smoke`;
3. verify the separate public immutable bucket with `immutable-media:smoke`;
4. set `SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=true`, keep classifier/OCR `unavailable`, and validate production configuration;
5. start the moderation and delivery workers;
6. set `SOCIAL_MEDIA_UPLOADS_ENABLED=true` and restart the API;
7. verify `/v1/capabilities` reports the managed-media path available;
8. upload a synthetic or owner-controlled Story image and verify it reaches `review_required`;
9. explicitly approve the exact asset with the operator review command;
10. verify the delivery worker moves it to `approved` with a public descriptor;
11. publish and read the Story through the mobile client.

For automatic moderation, configure and validate Rekognition first, keep `SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED=false`, then follow the same storage, worker, capability, and end-to-end evidence gates.

A failed storage smoke, public-delivery smoke, production configuration validation, worker failure, ambiguous manual-review target, or capability inconsistency blocks activation. Do not manually edit media state rows in PostgreSQL and do not expose the private Garage bucket.
