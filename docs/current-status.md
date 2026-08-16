# Smart Fitness Backend Current Status

Updated: 2026-08-16

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline before this branch: `3418898484686cbf50d79c453dd4ecdb11e9f3a1` (#253);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

## Current state

- **Push source:** source/CI preparation is complete for the currently authorized architecture. Remaining work is configured-provider/device/deployment evidence and rollout.
- **Labs interpretation:** #253 added explicit fail-closed model-backed interpretation composition behind `LAB_INTERPRETATION_ENABLED`; it remains disabled by default and consumes confirmed structured facts only.
- **Labs document processing:** this branch adds the missing configured runtime for private-storage-backed upload processing and Gemini document extraction. `LAB_PROCESSING_ENABLED=false` remains the default.
- **Labs lifecycle:** extracted rows remain review drafts and do not become health history until explicit user confirmation.
- **Stories:** S10 source remains merged; remaining work is runtime/deployment/device evidence or bounded reproduced defects.

## Labs processing runtime boundary

The new runtime is deliberately separated from Social moderation OCR and from Labs interpretation:

- production Labs processing requires configured private object storage;
- `LAB_EXTRACTION_PROVIDER=gemini` is the only configured extraction adapter in this branch;
- Gemini receives only the uploaded document bytes plus a bounded extraction instruction and returns schema-constrained result rows;
- extraction is transcription/normalization input only: diagnosis, treatment, medication dosing and inferred missing values are prohibited;
- the normal API exposes processing capability only when the master switch, private storage and extraction provider are all ready;
- `labs:processing-readiness` reports aggregate booleans only and makes no provider call;
- `labs:processing-worker` is a bounded one-shot worker over the existing persisted job queue and omits job/document/user identifiers from process output;
- production Compose now passes the already supported Coach/Labs/private-storage variables into the backend container;
- Docker/systemd examples expose explicit readiness/one-shot processing, with a separately installable timer template;
- `start:production` still does not schedule Labs processing automatically.

Operational rollout and rollback are documented in [`docs/operations/labs-processing-rollout.md`](operations/labs-processing-rollout.md).

## Active runtime work

Direct authorization has been recorded cross-repository to proceed with bounded staging/runtime evidence and required native/provider integration. Execution must preserve staged rollout, rollback capability, backend-only credentials, privacy boundaries and production-data safety.

Remaining work after this source package is validated includes:

- configure non-production private storage + Gemini credentials and collect synthetic Labs processing evidence;
- deploy the validated backend revision/migrations to the authorized environment;
- validate model interpretation with the separately gated structured-model runtime;
- finish mobile PDF picker dependency/native build rollout;
- wire HealthKit/Health Connect against the existing Steps contract and collect physical-device evidence;
- collect configured APNs/FCM and notification lifecycle evidence;
- collect second-device/account/offline lifecycle evidence.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- Labs rollout: [`docs/operations/labs-processing-rollout.md`](operations/labs-processing-rollout.md);
- push rollout: [`docs/operations/push-delivery-rollout.md`](operations/push-delivery-rollout.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md);
- cross-repository forward roadmap: mobile `docs/implementation-plan.md`.
