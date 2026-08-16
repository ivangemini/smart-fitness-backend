# Labs Processing Rollout

Updated: 2026-08-16

This runbook covers the explicitly authorized Labs private-storage and document-extraction runtime. Source readiness does not imply that any environment is activated.

## Safety boundary

The runtime is fail closed:

- `LAB_PROCESSING_ENABLED=false` is the default;
- private object storage must be configured and ready;
- `LAB_EXTRACTION_PROVIDER=gemini` plus backend-only Gemini credentials are required before processing can start;
- the API and worker do not expose provider credentials or raw provider responses;
- extracted rows remain drafts until the user reviews and confirms them;
- Gemini extraction is limited to transcription of visible laboratory result rows; diagnosis, treatment, medication dosing and inferred missing values are prohibited;
- `start:production` does not schedule the Labs worker;
- worker scheduling remains an explicit process-manager action and is protected by the existing `/etc/smart-fitness/workers.enabled` sentinel in the systemd template.

## Required configuration

Shared private storage:

- `PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible` in production;
- `PRIVATE_OBJECT_STORAGE_ENDPOINT_URL`;
- `PRIVATE_OBJECT_STORAGE_REGION`;
- `PRIVATE_OBJECT_STORAGE_BUCKET`;
- `PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID`;
- `PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY`.

Labs extraction:

- `LAB_PROCESSING_ENABLED=true`;
- `LAB_EXTRACTION_PROVIDER=gemini`;
- `LAB_GEMINI_API_KEY`;
- `LAB_GEMINI_MODEL`;
- optional `LAB_GEMINI_BASE_URL` and `LAB_GEMINI_TIMEOUT_MS`.

Keep all secrets in the approved environment/secret store. Never commit real values.

## Staging sequence

1. Deploy the exact validated backend commit with `LAB_PROCESSING_ENABLED=false`.
2. Apply forward-safe database migrations before application activation when the target revision includes unapplied migrations.
3. Configure private storage and Gemini credentials in the target environment while the Labs master switch remains disabled.
4. Build the backend and run `npm run labs:processing-readiness`.
5. Confirm the readiness output contains only booleans/schema metadata and does not contain credentials, user IDs, document IDs or object keys.
6. Enable `LAB_PROCESSING_ENABLED=true` in staging and restart only the targeted backend service.
7. Re-run `npm run labs:processing-readiness`; require `ready=true`.
8. Upload a non-sensitive synthetic laboratory fixture through the authenticated Labs upload flow.
9. Run exactly one `npm run labs:processing-worker` invocation.
10. Verify the document reaches `review_required`, extracted values are still drafts, and history remains unchanged before explicit user confirmation.
11. Exercise malformed provider output and provider-unavailable behavior; verify the job fails closed without leaking raw provider responses.
12. Only after staging evidence is captured, enable the periodic timer or equivalent bounded scheduler.

## Systemd template

Install the example files only after substituting the approved deployment paths:

- `deploy/systemd/smart-fitness-labs-processing.service.example`;
- `deploy/systemd/smart-fitness-labs-processing.timer.example`.

The timer invokes a one-shot worker. It does not keep an application request open and does not bypass persisted job claiming.

## Docker template

`deploy/docker-compose.workers.yml.example` exposes:

- `labs-processing-readiness`;
- `labs-processing-once`.

Both use the same backend environment file as the API container. The example does not activate a continuous worker automatically.

## Rollback

Rollback is configuration-first:

1. set `LAB_PROCESSING_ENABLED=false`;
2. stop/disable the Labs processing timer or scheduler;
3. restart the targeted backend API if its environment changed;
4. leave uploaded private objects and persisted job/audit data intact for investigation unless a separately approved retention action applies;
5. do not destroy database volumes, buckets or environment files;
6. if necessary, roll the application image back to the last validated commit after the feature has been disabled.

Disabling processing must not delete confirmed health history or silently confirm pending extraction drafts.

## Evidence to retain

Record only privacy-safe evidence:

- deployed source SHA;
- readiness manifest booleans;
- worker exit status and aggregate status;
- document lifecycle state transitions using synthetic test identifiers only;
- provider/model identifier when policy permits;
- timestamped rollout/rollback actions.

Do not retain API keys, signed upload URLs, private object keys, raw provider bodies, patient identifiers or uploaded medical documents in ordinary deployment logs.
