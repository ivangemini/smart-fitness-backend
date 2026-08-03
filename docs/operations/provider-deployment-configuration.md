# Provider Deployment Configuration Matrix

## Status

This document defines the source-prepared staging and production configuration
boundary for Smart Fitness provider integrations. It does not authorize account
creation, credentials, DNS, infrastructure changes, migration execution,
deployment, worker startup, provider calls, capability enablement, or production
activation.

The canonical templates are:

- `.env.example` for direct backend startup;
- `.env.production.example` for the production Compose shape.

Both templates intentionally keep managed media and password-reset delivery
disabled and select `unavailable` providers. Missing configuration therefore
preserves current behavior.

## Environment targeting

Every operational command must name one target explicitly:

- `staging` for non-production integration and smoke evidence;
- `production` for approved production rollout only.

Do not infer a target from the current directory, hostname, shell history, or
credential presence. Never copy staging credentials into production or vice
versa.

## Shared core matrix

| Configuration                    | Staging                              | Production                      | Secret |
| -------------------------------- | ------------------------------------ | ------------------------------- | ------ |
| `NODE_ENV`                       | `production`                         | `production`                    | No     |
| `PORT`                           | Explicit service port                | Explicit service port           | No     |
| `HOST`                           | `0.0.0.0` inside container           | `0.0.0.0` inside container      | No     |
| `LOG_LEVEL`                      | `info` or approved temporary `debug` | `info`                          | No     |
| `DATABASE_URL`                   | Staging database only                | Production database only        | Yes    |
| `AUTH_ACCESS_TOKEN_SECRET`       | Unique staging secret                | Unique production secret        | Yes    |
| `AUTH_REFRESH_TOKEN_SECRET`      | Unique staging secret                | Unique production secret        | Yes    |
| `AUTH_ACCESS_TOKEN_TTL_SECONDS`  | Reviewed default                     | Reviewed default                | No     |
| `AUTH_REFRESH_TOKEN_TTL_SECONDS` | Reviewed default                     | Reviewed default                | No     |
| `AUTH_ISSUER`                    | Environment-specific or canonical    | Canonical                       | No     |
| `AUTH_AUDIENCE`                  | Environment-specific or canonical    | Canonical                       | No     |
| `CORS_ALLOWLIST`                 | Exact staging web origins            | Exact production web origins    | No     |
| `TRUST_PROXY`                    | Exact staging proxy boundary         | Exact production proxy boundary | No     |

`APP_DOMAIN`, `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD` belong to
the production Compose wrapper. `POSTGRES_PASSWORD` and every URL embedding it
are secrets.

## Existing optional providers

Food-provider, Coach, and text-moderation settings remain independent from the
managed-media and password-reset program.

Food-provider keys:

- `FATSECRET_CLIENT_ID`;
- `FATSECRET_CLIENT_SECRET`;
- `FATSECRET_SCOPE`;
- `FATSECRET_TOKEN_URL`;
- `FATSECRET_API_BASE_URL`;
- `OPEN_FOOD_FACTS_BASE_URL`;
- `OPEN_FOOD_FACTS_USER_AGENT`;
- `FOOD_PROVIDER_PRIMARY_TIMEOUT_MS`;
- `FOOD_CACHE_ENABLED`.

Coach keys:

- `COACH_MODEL_ENABLED`;
- `COACH_MODEL_PROVIDER`;
- `COACH_MODEL_BASE_URL`;
- `COACH_MODEL_API_KEY`;
- `COACH_MODEL_DEFAULT_MODEL`;
- `COACH_NUTRITION_MODEL`;
- `COACH_STRENGTH_MODEL`;
- `COACH_COMBINED_MODEL`;
- `COACH_MODEL_TIMEOUT_MS`;
- `COACH_MODEL_MAX_OUTPUT_TOKENS`.

Social text-moderation keys:

- `SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED`;
- `SOCIAL_CONTENT_MODERATION_PROVIDER`;
- `SOCIAL_CONTENT_MODERATION_BASE_URL`;
- `SOCIAL_CONTENT_MODERATION_API_KEY`;
- `SOCIAL_CONTENT_MODERATION_MODEL`;
- `SOCIAL_CONTENT_MODERATION_TIMEOUT_MS`;
- `SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS`.

Keep `COACH_MODEL_ENABLED=false` and
`SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED=false` until their separate
rollout gates pass.

## Managed media matrix

The aggregate managed-media capability requires private storage, immutable
media delivery, classifier, and OCR configuration. Credentials alone do not
enable uploads.

### Product and worker controls

| Configuration                     | Staging preparation                | Production preparation     | Secret |
| --------------------------------- | ---------------------------------- | -------------------------- | ------ |
| `SOCIAL_MEDIA_UPLOADS_ENABLED`    | `false` until smoke gate           | `false` until rollout gate | No     |
| `SOCIAL_MEDIA_WORKER_CONCURRENCY` | Start at `1` or reviewed low value | Reviewed capacity value    | No     |

### Private object storage

| Configuration                              | Required staged value                       | Secret |
| ------------------------------------------ | ------------------------------------------- | ------ |
| `PRIVATE_OBJECT_STORAGE_PROVIDER`          | `s3_compatible` after infrastructure review | No     |
| `PRIVATE_OBJECT_STORAGE_ENDPOINT_URL`      | Exact HTTPS private-storage endpoint        | No     |
| `PRIVATE_OBJECT_STORAGE_REGION`            | Provider region identifier                  | No     |
| `PRIVATE_OBJECT_STORAGE_BUCKET`            | Private quarantine bucket                   | No     |
| `PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID`     | Least-privilege identity                    | Yes    |
| `PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY` | Least-privilege secret                      | Yes    |
| `PRIVATE_OBJECT_STORAGE_TIMEOUT_MS`        | Reviewed bounded timeout                    | No     |

The private identity must not grant public-read access or access to unrelated
buckets.

### Immutable media delivery

| Configuration                                | Required staged value                        | Secret |
| -------------------------------------------- | -------------------------------------------- | ------ |
| `IMMUTABLE_MEDIA_DELIVERY_PROVIDER`          | `s3_compatible` after infrastructure review  | No     |
| `IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL`      | Exact HTTPS delivery-origin endpoint         | No     |
| `IMMUTABLE_MEDIA_DELIVERY_REGION`            | Provider region identifier                   | No     |
| `IMMUTABLE_MEDIA_DELIVERY_BUCKET`            | Separate public-delivery bucket or namespace | No     |
| `IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL`   | Exact trusted HTTPS public base              | No     |
| `IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID`     | Least-privilege write/delete identity        | Yes    |
| `IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY` | Least-privilege secret                       | Yes    |
| `IMMUTABLE_MEDIA_DELIVERY_TIMEOUT_MS`        | Reviewed bounded timeout                     | No     |

Do not reuse a public delivery URL as a private object-storage endpoint. Public
readability is controlled by the later bucket/CDN policy slice, not by this
template.

### Amazon Rekognition

| Configuration                          | Required staged value                         | Secret |
| -------------------------------------- | --------------------------------------------- | ------ |
| `AMAZON_REKOGNITION_REGION`            | Source-supported AWS region                   | No     |
| `AMAZON_REKOGNITION_ACCESS_KEY_ID`     | Least-privilege Rekognition identity          | Yes    |
| `AMAZON_REKOGNITION_SECRET_ACCESS_KEY` | Least-privilege secret                        | Yes    |
| `AMAZON_REKOGNITION_SESSION_TOKEN`     | Optional short-lived session token            | Yes    |
| `MEDIA_CLASSIFIER_PROVIDER`            | `amazon_rekognition`                          | No     |
| `MEDIA_CLASSIFIER_TIMEOUT_MS`          | Reviewed bounded timeout                      | No     |
| `MEDIA_CLASSIFIER_MAX_ATTEMPTS`        | `1..3`, accounting for worker retry ownership | No     |
| `MEDIA_OCR_PROVIDER`                   | `amazon_rekognition`                          | No     |
| `MEDIA_OCR_TIMEOUT_MS`                 | Reviewed bounded timeout                      | No     |
| `MEDIA_OCR_MAX_ATTEMPTS`               | `1..3`, accounting for worker retry ownership | No     |

Staging and production must use separate identities or independently scoped
credentials. Never place these values in Expo configuration.

## Password-reset delivery matrix

| Configuration                          | Staging preparation                        | Production preparation                   | Secret |
| -------------------------------------- | ------------------------------------------ | ---------------------------------------- | ------ |
| `PASSWORD_RESET_DELIVERY_ENABLED`      | `false` until real non-production evidence | `false` until production gate            | No     |
| `PASSWORD_RESET_DELIVERY_PROVIDER`     | `resend` after account review              | `resend` after production review         | No     |
| `PASSWORD_RESET_DELIVERY_API_KEY`      | Staging-scoped API key                     | Production-scoped API key                | Yes    |
| `PASSWORD_RESET_FROM_ADDRESS`          | Verified staging sender                    | Verified production sender               | No     |
| `PASSWORD_RESET_APP_LINK_BASE_URL`     | Exact owned staging HTTPS reset route      | Exact owned production HTTPS reset route | No     |
| `PASSWORD_RESET_DELIVERY_TIMEOUT_MS`   | Reviewed bounded timeout                   | Reviewed bounded timeout                 | No     |
| `PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS` | `1..3`; default `1`                        | `1..3`; default `1`                      | No     |

`PASSWORD_RESET_APP_LINK_BASE_URL` must end exactly in
`/auth/reset-password`, contain no query or fragment, and match the value used
when producing the corresponding native mobile build. A configured sender,
link, and API key still leave delivery disabled.

## Secret inventory

The following values must come from an approved secret store and must not appear
in repository files, logs, diagnostics, issue comments, pull-request bodies,
smoke output, or shell history:

- `DATABASE_URL` when it embeds credentials;
- `POSTGRES_PASSWORD`;
- `AUTH_ACCESS_TOKEN_SECRET`;
- `AUTH_REFRESH_TOKEN_SECRET`;
- `FATSECRET_CLIENT_SECRET`;
- `COACH_MODEL_API_KEY`;
- `SOCIAL_CONTENT_MODERATION_API_KEY`;
- `PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID` and
  `PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY`;
- `IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID` and
  `IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY`;
- `AMAZON_REKOGNITION_ACCESS_KEY_ID`,
  `AMAZON_REKOGNITION_SECRET_ACCESS_KEY`, and
  `AMAZON_REKOGNITION_SESSION_TOKEN`;
- `PASSWORD_RESET_DELIVERY_API_KEY`.

Access-key identifiers are treated as confidential operational metadata even
when a provider does not classify them as passwords.

## Fail-closed staging preparation

Before any enablement flag changes:

1. select one explicit target environment;
2. inject secrets without printing them;
3. run production configuration validation;
4. start the backend with product flags still `false`;
5. verify privacy-safe capability output reports configured and ready but
   disabled;
6. start workers only after database migration and readiness checks pass;
7. run the later non-production smoke scripts with synthetic fixtures;
8. collect bounded evidence without user content or provider payloads;
9. request explicit approval before changing an enablement flag.

A failed validation, missing association file, provider outage, unverified
sender, public bucket exposure, migration mismatch, or capability inconsistency
blocks rollout.

## Production separation

Production values must not be copied mechanically from staging. At minimum,
production requires separate review of:

- database and authentication secrets;
- storage buckets or namespaces and access policies;
- CDN/public base URL and origin policy;
- Rekognition region, identity, quotas, and retry budget;
- Resend API key, verified sender, and link domain;
- Apple and Android link association files;
- worker concurrency and process-manager configuration;
- migration, rollout, capability-enable, and rollback order.

The detailed storage/CDN policies, DNS and association requirements, smoke
scripts, rollout order, outage handling, key rotation, legal hold, and rollback
procedures are separate P6 slices.
