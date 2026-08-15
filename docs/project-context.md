# Smart Fitness Backend Project Context

Updated: 2026-08-15

## Role and documentation contract

This repository is the production server authority for Smart Fitness.

Repositories:

- backend: `ivangemini/smart-fitness-backend`;
- mobile: `ivangemini/smart-fitness-app`;
- production API: `https://api.peptonio.com`.

**This file is the canonical detailed backend baseline.** Keep exact source, migration, API, data-model, ownership, privacy, provider-gating and source-completion facts here. `docs/current-status.md`, `docs/handoffs/latest.md` and cross-repository roadmap files should remain short and link back here instead of copying this baseline.

Exact code, migrations, tests and current Git history override this document if it becomes stale. The canonical forward roadmap remains mobile `docs/implementation-plan.md`.

## Verified source baseline

Current runtime/source checkpoint:

- repository: `ivangemini/smart-fitness-backend`;
- runtime/source merge: `2b73f34e168d7a6a1dd4087df1a1992e44137d54` (#241);
- #241 exact-head Backend CI passed before merge with no unresolved review threads;
- open backend runtime/source PRs at the 2026-08-15 checkpoint: none;
- routine backend CI runner class: `[self-hosted, linux, x64, hermes-backend-ci]`.

Recent merged source sequence relevant to the active cross-repository program:

- #229 — Stories S10 backend source;
- #230 — Phase 12 Labs backend source;
- #231 — provider-neutral push delivery contracts;
- #232 — persistent authenticated push registrations/API;
- #233 — current-device push-registration cleanup during authenticated logout;
- #234 — remote-session and revoke-others registration cleanup;
- #237 — durable PostgreSQL push delivery outbox and provider-neutral worker;
- #238 — transactional Story reply/like/reaction enqueue and source-removal cancellation;
- #239 — expired, non-revoked sessions excluded from the active-session/device list;
- #240 — Story push-preference opt-out cancellation plus enqueue/opt-out race serialization;
- #241 — authenticated-device push-registration authority, Labs storage-error privacy hardening, strict Labs → Coach/model exposure policy and test-checked API/data-model references.

A merge to `main` is source state only. It does not prove deployment, production migration execution, configured provider behavior, worker scheduling, physical-device behavior or release activation.

## Push delivery baseline

### Registration and session lifecycle

Backend source owns authenticated push-registration state by account and authenticated session device. Client payloads do not select push-registration ownership/device authority.

Merged behavior includes:

- persistent `pushDeviceRegistrations` ownership by authenticated user/device;
- authenticated register/unregister routes;
- registration POST derives `deviceId` from `request.auth.device.id` and its strict body rejects a client-selected `deviceId` (#241);
- platform/provider validation;
- atomic provider-token/account handoff;
- normal responses that do not echo reusable provider credentials;
- current-device registration invalidation on authenticated logout (#233);
- remote-session deletion and revoke-others cleanup (#234);
- active-session listing that excludes expired sessions (#239).

#239 changes active-list presentation semantics only. Cleanup/revocation remains intentionally broader and may still revoke an expired-but-unrevoked owned session and invalidate its device registration.

### Durable outbox and worker — #237

Migration `0052_push_delivery_outbox` and the Drizzle schema add durable account/device delivery jobs.

The provider-neutral worker/source boundary includes:

- idempotent enqueue;
- atomic claim/lease semantics;
- stale-worker fencing by claim identity;
- bounded retry/backoff using the existing push retry policy;
- injected APNs/FCM transport contracts rather than embedded provider activation;
- no raw reusable APNs/FCM credential copied into ordinary outbox payloads;
- exact attempted-registration invalid-token handling;
- credential-rotation race protection so delayed provider feedback cannot invalidate a newer token;
- terminal handling for missing registration/provider or exhausted attempts;
- PostgreSQL lifecycle evidence for idempotency, stale claims, token rotation, invalidation and account cascade.

### Story interaction composition — #238

Persisted Story replies, likes and reactions can transactionally enqueue one durable job per eligible active registration when the explicit delivery-availability seam and owner preference allow delivery.

Merged source also cancels undelivered Story jobs when their source interaction is removed or the owning Story is deleted/expired. Generic privacy-safe copy and the reviewed mobile destination `/social/story/:storyId` are used by the source contract.

Current application composition remains fail closed unless provider availability is explicitly supplied.

### Story preference convergence — #240

Story interaction enqueue and preference changes serialize on the PostgreSQL preference row.

When the owner disables Story interaction push:

- only matching Story interaction jobs are targeted;
- pending, retryable and claimed matches are terminalized in the same transaction;
- stale claim/provider bookkeeping is cleared;
- a stale claimed worker cannot later finalize or retry the terminalized row;
- PostgreSQL coverage proves both serialization orders of the enqueue-versus-opt-out race.

Database cancellation cannot retract an external provider send that already started. That is a runtime/provider boundary, not a database guarantee.

### External activation remains closed

The source baseline above does **not** activate real external push delivery. Still separately gated:

- concrete APNs/FCM adapters;
- provider credentials;
- configured-environment provider evidence;
- production worker scheduling;
- native permission UX;
- native device-token acquisition/rotation and synchronization;
- offline logout/reconnect server convergence without retaining reusable auth credentials;
- final external notification content/privacy policy;
- physical-device and second-account/device isolation evidence;
- backend deployment and production migration execution.

## Labs / Analyses baseline

Phase 12 Labs source is a private, server-authoritative domain separate from private revisioned `AppState` synchronization.

Backend source includes:

- owner-scoped lab documents, extraction drafts, confirmed results and processing jobs;
- private upload/provider seams that fail closed when unavailable;
- public storage-unavailable errors that do not expose object-storage/provider diagnostics (#241);
- review-before-confirmation;
- confirmed marker reads and history;
- panel comparison using descriptive classification movement only;
- confirmed-document interpretation context, bounded structured output and audit/provenance;
- account deletion/privacy/export lifecycle controls.

Provider-backed storage/OCR/model execution remains capability-gated. The Labs → Coach/model contract is confirmed-structured-facts-only: raw document bytes, OCR/full extracted text, object-storage internals and provider payloads are prohibited at that boundary, the Zod tool contracts are strict, and unknown/private extras fail closed. See `docs/architecture/labs-model-exposure-policy.md`. Source composition does not authorize production provider activation, deployment, migrations, ordinary Coach/Companion runtime wiring or unrestricted raw-document model access.

Mobile confirmed-result interpretation presentation is already source-complete. Do not build a duplicate backend interpretation state layer merely because provider/native/runtime evidence remains gated.

## Social, Stories and managed media baseline

Social, Stories and managed media are server-authoritative domains separate from private revisioned sync.

The backend owns authenticated profile/relationship/feed/Story/notification/report state, moderation boundaries, managed-media lifecycle, Story visibility, Close Friends, viewer activity, replies, Archive/Highlights and interaction lifecycle.

Provider-backed moderation, classifier, OCR, storage and delivery capabilities remain environment-dependent and fail closed when required dependencies are not configured.

Raw provider payloads, secrets, private object keys, hidden prompts and hidden reasoning must not cross public contracts.

## Synchronization baseline

Ownership-safe revisioned synchronization exists for:

- weight history;
- completed workout sessions and sets;
- workout templates;
- food entries;
- nutrition targets;
- fitness profiles;
- user limitations;
- recovery check-ins;
- body measurements;
- training programs;
- custom exercises;
- meal templates;
- Nutrition library items.

Required invariants include stable entity IDs, schema-versioned payloads, ISO timestamps, idempotency, authoritative server revisions, tombstones, persisted conflicts, ownership enforcement and deterministic retry/replay behavior.

Source-level hardening is complete for the current contracts. Physical standalone-runtime and real second-device conflict/reconciliation evidence remain operational tasks.

## AI Coach baseline

Required execution architecture:

```text
Fastify endpoint
→ Orchestrator
→ typed specialized Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL / Drizzle
```

Implemented backend categories include Nutrition, Strength, Safety & Recovery, Combined Review and Combined Proposal with explicit confirmation/application boundaries, persisted run history, provenance and trust state.

Deterministic workers own authoritative calculations and hard guardrails. Provider-backed structured-model execution is server-only and capability-gated. Automatic application is prohibited and hidden chain-of-thought is never persisted.

## Stack and layering

Stack:

- Node.js 22;
- TypeScript;
- Fastify;
- PostgreSQL 16;
- Drizzle ORM;
- Zod;
- Pino;
- Vitest;
- Docker Compose and Caddy for production composition.

Dependency direction:

```text
routes
→ application/services
→ repositories
→ PostgreSQL / Drizzle
```

Routes authenticate/authorize, validate trust-boundary input and invoke services. SQL, provider prompts and business calculations do not belong in route handlers.

## Backend authority and privacy

The backend owns:

- authentication, sessions, devices and account ownership;
- synchronized revisions, conflicts, tombstones and idempotency;
- Coach context/orchestration/validation/persistence/confirmation;
- provider credentials and provider calls;
- Social, Stories and managed-media authority;
- Labs server authority;
- account deletion and durable recovery receipts;
- technical data inventory, retention and export-source policy.

Ownership identifiers from client payloads are never trusted as authority.

Source controls do not by themselves prove provider deletion, backup expiry, CDN invalidation, worker scheduling, deployed-route activation, secure export delivery or legal compliance.

## Current reference surfaces

Use these checked references rather than reconstructing contracts from old mobile copies:

- `docs/api-reference.md` — current literal Fastify route inventory;
- `docs/data-model.md` — current exported Drizzle schema/table inventory and ownership map;
- `docs/architecture/README.md` — focused architecture index;
- `docs/privacy/` — privacy, export and lifecycle contracts;
- `docs/operations/` — operational controls and recovery;
- `docs/deployment.md` — deployment composition.

`tests/documentation-reference.test.ts` verifies that the API and schema inventories remain aligned with source.

## Documentation hierarchy

When statements conflict, use this order:

1. exact code, migrations, schemas, tests and current Git history;
2. this file for the canonical detailed backend baseline;
3. focused architecture/privacy/operations/security/deployment contracts;
4. `docs/current-status.md` for the short current checkpoint;
5. `docs/handoffs/latest.md` for continuation state;
6. mobile `docs/implementation-plan.md` for forward cross-repository sequencing;
7. README and historical PR descriptions.

Permanent execution rules belong in `AGENTS.md`.

## Change discipline

A pull request that changes supported routes, exported schema keys, data ownership, privacy classification, source-completion state, provider gates or deployment boundaries must update the corresponding canonical reference in the same change.

Do not recreate backend architecture/API/database copies inside the mobile repository. Do not copy the detailed baseline into status, handoff or roadmap files; link to this document and record only the delta/current action there.
