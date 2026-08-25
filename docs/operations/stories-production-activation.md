# Stories Production Activation

## Purpose

This runbook closes the production activation path for the already-reviewed Social Stories contracts. It does not add a new Social domain or weaken managed-media moderation.

A Story image may be published only after the existing managed-media lifecycle reaches `approved` and has an immutable public descriptor. Private object storage alone is therefore necessary but not sufficient.

## Current production checkpoint — 2026-08-25

Verified externally for deployed backend SHA `aaa06cee55bff02b20ab0897caeaf37e2bb19fe4`:

- backend health passes and API version reports `1.0.0`;
- `storage.peptonio.com` resolves publicly over IPv4/IPv6 and serves valid HTTPS;
- Garage is healthy, layout version 1 is applied and the private bucket exists;
- Garage backend credentials are read/write only;
- private-storage presigned `PUT`, `HEAD`, `GET` and `DELETE` smoke passes;
- Garage has no directly published ports;
- the private bucket does not expose website hosting;
- no secret leak was detected in the supplied production evidence.

This evidence proves the private quarantine/storage leg only. It does not prove managed-media moderation, immutable delivery, worker scheduling, or public Story publication.

## Source composition defect fixed by this package

Before this package, `.env.production.example` defined the complete Social managed-media provider matrix, but `docker-compose.prod.yml` did not forward the Social upload flag, immutable-delivery settings, Amazon Rekognition settings, classifier/OCR settings, or Social text-moderation settings into the production backend container.

That made production Stories impossible to activate through the documented environment even when the operator populated valid values.

The production Compose file must forward the existing variables without changing their fail-closed defaults. In particular:

- `SOCIAL_MEDIA_UPLOADS_ENABLED` remains `false` by default;
- `IMMUTABLE_MEDIA_DELIVERY_PROVIDER` remains `unavailable` by default;
- `MEDIA_CLASSIFIER_PROVIDER` remains `unavailable` by default;
- `MEDIA_OCR_PROVIDER` remains `unavailable` by default.

Production environment validation continues to reject enabled uploads unless real production providers and required settings are present.

## Remaining activation prerequisites

Before enabling Stories image uploads in production, all of the following must be true:

1. **Private storage:** configured and smoke-tested S3-compatible storage. This leg is currently verified with Garage.
2. **Immutable media delivery:** a separate approved public delivery bucket/namespace and HTTPS public base URL, with write credentials held only by the backend/worker runtime.
3. **Media classifier:** the reviewed production provider is configured and ready.
4. **Media OCR:** the reviewed production provider is configured and ready.
5. **Workers:** moderation processing and derivative-delivery processing are running; recovery, upload-expiry and cleanup operations are scheduled according to `social-media-workers.md`.
6. **Readiness:** `npm run social:media-worker-readiness` reports the required operations ready without exposing provider details.
7. **Bounded synthetic evidence:** the managed-media path completes quarantine → moderation → immutable delivery → approved using synthetic media and cleanup succeeds.
8. **Capability:** only after the previous gates pass, set `SOCIAL_MEDIA_UPLOADS_ENABLED=true`, validate production configuration, restart the backend on the exact approved SHA and verify `/v1/capabilities` plus an authenticated synthetic upload.
9. **Mobile evidence:** create one Story from the signed iPhone build, wait for approval, publish it, open it from another eligible account/session, mark it viewed and delete it; record only bounded aggregate evidence.

Do not enable uploads while classifier/OCR or immutable delivery are unavailable. Do not bypass moderation by attaching quarantined media directly to Stories.

## Provider settings

The existing production contract uses:

- S3-compatible private object storage;
- S3-compatible immutable media delivery;
- Amazon Rekognition for both media classification and OCR.

The exact environment matrix is documented in `.env.production.example` and `provider-deployment-configuration.md`. Credentials remain outside Git and must not be copied into CI logs, documentation, PRs or screenshots.

Private Garage storage may remain separate from public immutable delivery. Do not make the current private bucket public merely to satisfy the Story URL contract.

## Worker startup order

Use the existing worker runbook as authority. The required order is:

1. validate strict production configuration;
2. start/restart the API and verify health/capabilities;
3. run `npm run social:media-worker-readiness`;
4. run bounded one-shot upload-expiry, cleanup and recovery operations;
5. start moderation processing;
6. start derivative-delivery processing;
7. verify aggregate worker health;
8. enable `SOCIAL_MEDIA_UPLOADS_ENABLED` only after the full path is proven.

Worker scheduling and the product capability flag are separate actions. Credentials alone never activate Stories uploads.

## Rollback

If production evidence fails after activation:

1. set `SOCIAL_MEDIA_UPLOADS_ENABLED=false` and restart the API;
2. stop new moderation/delivery processing only when required by the incident;
3. preserve database rows and private objects for bounded recovery;
4. do not manually rewrite media state/state versions or remove legal holds;
5. return to the last exact green backend SHA if the defect is source-related;
6. re-run readiness and synthetic evidence before re-enabling uploads.

## Unrelated blockers

Labs Gemini configuration and off-host Garage recovery evidence are tracked separately. They do not justify weakening the Stories media gates. Off-host recovery remains an infrastructure risk for any user media stored in the single-node Garage deployment and should be closed independently.

## References

- `../../.env.production.example`
- `../../docker-compose.prod.yml`
- `provider-deployment-configuration.md`
- `social-media-workers.md`
- `private-object-storage-garage.md`
- `../architecture/social-media-worker-runtime.md`
