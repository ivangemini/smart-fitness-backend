# Smart Fitness Backend Project Context

Updated: 2026-08-17

## Role and documentation contract

This repository is the production server authority for Smart Fitness.

Repositories:

- backend: `ivangemini/smart-fitness-backend`;
- mobile: `ivangemini/smart-fitness-app`;
- production API: `https://api.peptonio.com`.

**This file is the canonical detailed backend baseline.** Keep exact source, migration, API, data-model, ownership, privacy, provider-gating and source-completion facts here. `docs/current-status.md`, `docs/handoffs/latest.md` and cross-repository roadmap files should remain short and link back here instead of copying this baseline.

Exact code, migrations, tests and current Git history override this document if it becomes stale. The canonical forward roadmap remains mobile `docs/implementation-plan.md`.

## Verified source/runtime baseline

Current backend checkpoint:

- repository: `ivangemini/smart-fitness-backend`;
- latest runtime/operations merge: `e67e446c7819ae531da35f8a9a00c6c17eb50bad` (#256);
- routine backend CI runner class: `[self-hosted, linux, x64, hermes-backend-ci]`.

Relevant recent sequence for the active Phase 14 runtime program:

- #252 — push rollout/readiness tooling and production Compose push-variable plumbing;
- #253 — fail-closed Labs structured-model interpretation composition;
- #254 — fail-closed Labs private-processing runtime, Gemini extraction, private-storage composition, readiness, bounded worker and rollout/rollback plumbing;
- #255 — isolated Hermes staging topology with dedicated PostgreSQL state/networking, loopback-only backend ingress and separate provider egress;
- #256 — permanent bounded staging bootstrap, staging-env isolation guards and real Hermes fail-closed staging evidence.

#256 passed exact-head Backend CI, PostgreSQL CI and Account Deletion Receipt CI before merge.

A merge to `main` proves reviewed source/CI state only unless runtime evidence is explicitly recorded below. It does not by itself prove production deployment, provider credentials, production scheduling, physical-device behavior or store/release activation.

## Hermes isolated staging baseline

The repository now owns a separate non-production topology under `deploy/docker-compose.staging.yml` and a bounded `npm run staging:bootstrap` entrypoint.

Verified runtime evidence from the authoritative `hermes-backend-ci-01` runner:

- Compose project `smart-fitness-staging` booted independently from production;
- backend was bound only to `127.0.0.1:3100 -> 3000/tcp`;
- staging PostgreSQL had no host port;
- dedicated staging PostgreSQL state/private networking and separate backend provider egress remained in use;
- staging secrets were generated independently and stored outside the repository in a runner-owned `0600` environment file;
- loopback `/health` succeeded;
- Labs readiness was verified as `enabled=false`, `storageReady=false`, `extractionReady=false`, `interpretationEnabled=false`, `ready=false`;
- no Labs worker or periodic scheduler was enabled;
- production Compose, production environment files, production credentials and production user data were not used.

The temporary PR-only evidence hook was removed before #256 merge. Permanent bootstrap guards reject `.env.production`, relative environment paths and environment files inside the repository.

Runbook: `docs/operations/isolated-staging.md`.

## Push delivery baseline

### Registration and session lifecycle

Backend source owns authenticated push-registration state by account and authenticated session device. Client payloads do not select push-registration ownership/device authority.

Merged behavior includes:

- persistent push-device registration ownership by authenticated user/device;
- authenticated register/unregister routes and platform/provider validation;
- atomic provider-token/account handoff;
- current-device registration invalidation on authenticated logout;
- remote-session and revoke-others registration cleanup;
- active-session listing that excludes expired sessions;
- normal public responses that do not echo reusable provider credentials.

### Durable outbox and worker

The durable PostgreSQL push-delivery outbox provides:

- idempotent enqueue;
- atomic claim/lease semantics and stale-worker fencing;
- bounded retry/backoff;
- injected APNs/FCM transport contracts;
- exact attempted-registration invalid-token handling;
- credential-rotation race protection;
- terminal handling for missing registration/provider or exhausted attempts;
- cancellation/convergence for Story source removal and preference opt-out.

### Concrete provider runtime

Current source also includes concrete fail-closed APNs/FCM composition, readiness tooling and rollout templates. Production Compose can receive the reviewed push configuration, but provider credentials and production scheduling remain deliberate activation gates.

Remaining push evidence is external:

- configured APNs/FCM staging sends and failure/retry/timeout/restart behavior;
- physical-device permission/token/delivery/deep-link behavior;
- second-account/device isolation and handoff evidence;
- offline/reconnect ordering;
- production scheduling/rollout evidence.

## Labs / Analyses baseline

Labs is a private, server-authoritative domain separate from private revisioned `AppState` synchronization.

Backend source includes:

- owner-scoped lab documents, extraction drafts, confirmed results and processing jobs;
- private signed-upload/provider seams that fail closed when unavailable;
- PDF/JPEG/PNG/HEIC processing contracts;
- bounded Gemini extraction with strict structured validation;
- no diagnosis, treatment, missing-value inference or unit conversion in extraction;
- review-before-confirmation and draft-only extracted rows;
- confirmed marker reads/history and descriptive panel comparison;
- confirmed-document interpretation context, bounded structured output and provenance/audit;
- account deletion/privacy/export lifecycle controls;
- privacy-safe `labs:processing-readiness`;
- bounded one-shot `labs:processing-worker`;
- Docker/systemd rollout/rollback templates.

### Labs model/privacy boundary

The Labs → Coach/model contract is confirmed-structured-facts-only. Raw document bytes, OCR/full extracted text, private object-storage internals and raw provider payloads are prohibited at that boundary. Unknown contract fields fail closed. See `docs/architecture/labs-model-exposure-policy.md`.

Hidden chain-of-thought is never persisted. Provider/model identity comes from the transport/runtime boundary, not generated model fields.

### Current Labs runtime gate

Initial isolated staging boot/health is complete and proven fail-closed. Remaining configured-provider evidence requires:

1. staging-only **HTTPS** S3-compatible private storage/namespace and credentials;
2. staging-only Gemini credential/model;
3. readiness `ready=true` after configuration;
4. one synthetic document through the normal upload path;
5. exactly one bounded worker pass;
6. privacy-safe success/error/redaction/lifecycle evidence before any periodic scheduler is enabled.

The shared S3-compatible transport intentionally rejects non-HTTPS endpoints and uses ordinary TLS trust. Do not weaken TLS validation or add a plain internal MinIO endpoint merely to bypass the storage evidence gate.

Production provider activation and periodic scheduling remain separate rollout decisions.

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

## Authentication/session baseline

Backend owns access/refresh sessions and device authority. Refresh-token rotation uses atomic compare-and-swap semantics rather than an unconditional session write, preventing concurrent reuse from minting multiple independently valid refreshed credentials from one presented refresh token.

Session/logout/revoke flows preserve push-registration cleanup and account ownership boundaries. Client-supplied ownership identifiers are never trusted as authority.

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

Source controls do not by themselves prove provider deletion, backup expiry, CDN invalidation, worker scheduling, production-route activation, secure export delivery or legal compliance.

## Current reference surfaces

Use these checked references rather than reconstructing contracts from old mobile copies:

- `docs/api-reference.md` — current literal Fastify route inventory;
- `docs/data-model.md` — current exported Drizzle schema/table inventory and ownership map;
- `docs/architecture/README.md` — focused architecture index;
- `docs/privacy/` — privacy, export and lifecycle contracts;
- `docs/operations/` — operational controls and recovery;
- `docs/deployment.md` — deployment composition;
- `docs/operations/isolated-staging.md` — current isolated Hermes staging contract and bootstrap.

`tests/documentation-reference.test.ts` verifies that API/schema inventories and required canonical documentation references remain aligned with source.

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
