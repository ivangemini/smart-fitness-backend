# Latest Handoff

Updated: 2026-08-16

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline before this branch: `3418898484686cbf50d79c453dd4ecdb11e9f3a1` (#253).

Phase 14 push source is prepared through concrete APNs/FCM transports, durable delivery, registration lifecycle hardening, privacy-safe readiness tooling and one-shot operational entrypoints. Remaining push work is configured-provider/device/deployment evidence and rollout.

## Current Labs runtime package

#253 merged explicit fail-closed Labs interpretation composition. This branch completes the next authorized runtime slice for document processing:

- `LAB_PROCESSING_ENABLED=false` by default;
- private object storage is mandatory when processing is enabled;
- `LAB_EXTRACTION_PROVIDER=gemini` composes a dedicated Labs extraction adapter rather than reusing Social moderation OCR semantics;
- the Gemini adapter accepts PDF/JPEG/PNG/HEIC document bytes and requests schema-constrained transcription of visible laboratory result rows only;
- provider output is validated before it enters deterministic Labs normalization/review;
- the existing persisted `LabProcessingWorker` remains the job owner;
- normal API composition exposes processing only when storage + extraction are ready;
- `labs:processing-readiness` performs no provider request and emits aggregate readiness only;
- `labs:processing-worker` is one-shot and emits no user/document/job identifiers;
- production Compose/env templates now carry the required Labs, structured-model and private-storage variables;
- Docker/systemd examples provide explicit one-shot execution and an optional timer, without changing `start:production`.

## Invariants to preserve

- extracted values remain drafts until explicit user review/confirmation;
- raw document extraction and confirmed-result interpretation remain separate trust boundaries;
- extraction must not diagnose, prescribe, infer absent values or change units;
- model/provider activation remains explicit and server-side;
- provider secrets and raw provider responses never enter mobile DTOs or ordinary worker output;
- private object storage remains private and account-owned;
- production data, buckets, database volumes and environment files must not be destructively modified;
- push delivery remains staged, privacy-minimized and rollback-capable.

## Next work after merge

1. configure non-production storage + Gemini credentials and run the readiness preflight;
2. deploy the exact validated backend revision and any pending forward-safe migrations to the authorized environment;
3. process a synthetic Labs fixture and capture lifecycle evidence through `review_required` without auto-confirmation;
4. complete the mobile native dependency batch: PDF document picker + iOS HealthKit and Android Health Connect adapters;
5. build/install the native app and collect physical-device Steps/Labs/push evidence;
6. enable production workers/providers only after the corresponding staged evidence and rollback checks pass.

Operational Labs instructions: [`../operations/labs-processing-rollout.md`](../operations/labs-processing-rollout.md).

Direct authorization for these bounded runtime/native/deployment workstreams has been recorded cross-repository. Credentials remain backend-only and destructive production actions remain prohibited.
