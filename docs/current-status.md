# Smart Fitness Backend Current Status

Updated: 2026-08-16

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline before this branch: `b1643893fc42c57ceaaa54094a1c1c4e1e58b068` (#252);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

Recent Phase 14 push source includes the durable PostgreSQL outbox/worker, Story enqueue/cancellation, registration freshness lease, APNs/FCM transports, atomic refresh rotation, privacy-safe readiness tooling and one-shot rollout entrypoints. Provider credentials and provider delivery remain environment-dependent.

## Current state

- **Push source:** source/CI preparation is complete for the currently authorized architecture. Remaining work is configured-provider/device/deployment evidence and rollout.
- **Labs:** provider-neutral upload/review/history/comparison/interpretation contracts are complete. This branch opens one explicitly authorized runtime composition slice: model-backed interpretation can be enabled with `LAB_INTERPRETATION_ENABLED=true` only when the existing structured model runtime is configured. The default remains disabled.
- **Labs import/processing:** private storage, extraction/OCR worker composition and deployed runtime evidence remain separate from interpretation composition and must not be inferred from this branch.
- **Stories:** S10 source remains merged; remaining work is runtime/deployment/device evidence or bounded reproduced defects.

## Labs interpretation activation boundary

The normal application composition previously exposed Labs interpretation only when a provider was injected manually. This branch adds an explicit server-side activation gate while preserving fail-closed behavior:

- `LAB_INTERPRETATION_ENABLED` defaults to `false`;
- enabling it requires the configured provider-neutral `StructuredModelClient` runtime;
- normal `createApp()` composes `StructuredModelLabInterpretationProvider` only when that gate is enabled;
- explicit provider overrides remain available for tests/specialized composition;
- the existing confirmed-structured-facts-only Labs interpretation context/output contracts remain unchanged;
- no provider secret, model payload, hidden prompt or raw document/OCR data is exposed to mobile DTOs.

This source change does not itself deploy the backend, add credentials, activate OCR, schedule a worker, run migrations or enable interpretation in any environment.

## Active runtime work

Direct authorization has been recorded cross-repository to proceed with bounded staging/runtime evidence and required native/provider integration. Execution must still preserve staged rollout, rollback capability, backend-only credentials, privacy boundaries and production-data safety.

Remaining work includes:

- configured non-production APNs/FCM runtime evidence;
- physical-device notification and native-health evidence;
- Labs private-storage/extraction worker composition and provider evidence;
- Labs model interpretation provider evidence after explicit environment activation;
- PDF native picker dependency/build rollout;
- second-device/account/offline lifecycle evidence;
- deployment/migration execution only in the specifically authorized environment and without destructive cleanup.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- push rollout runbook: [`docs/operations/push-delivery-rollout.md`](operations/push-delivery-rollout.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md);
- cross-repository forward roadmap: mobile `docs/implementation-plan.md`.
