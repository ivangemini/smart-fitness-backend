# Smart Fitness Backend Project Context

Updated: 2026-08-19

## Role and documentation contract

This repository is the production server authority for Smart Fitness.

Repositories:

- backend: `ivangemini/smart-fitness-backend`;
- mobile: `ivangemini/smart-fitness-app`;
- production API: `https://api.peptonio.com`.

**This file is the canonical detailed backend baseline.** Keep exact source, migration, API, data-model, ownership, privacy, provider-gating and source-completion facts here. `docs/current-status.md`, `docs/handoffs/latest.md` and cross-repository roadmap files should stay shorter and link back here.

Exact code, migrations, tests and current Git history override this document if it becomes stale. The canonical forward roadmap is mobile `docs/implementation-plan.md`.

## Verified source baseline

Current verified backend `main`:

- repository: `ivangemini/smart-fitness-backend`;
- source checkpoint: `eebca930893f3b2a5bcc4e2293873695d1bbb3c6` (#271);
- routine backend CI runner: `[self-hosted, linux, x64, hermes-backend-ci]`.

Important merged sequence after the earlier Push/Stories/Labs source baseline includes:

- provider-neutral Push registration/outbox/session lifecycle and Story interaction delivery work through the Phase 14 source program;
- isolated staging and bounded Labs/Stories evidence tooling;
- #266 — minimal structured Coach question router;
- #267 — minimized question evidence and strict answer boundary;
- #269 — authenticated read-only `POST /v1/coach/questions` composition;
- #270 — bounded confirmed structured Labs overview/marker-history question evidence;
- #271 — dedicated bounded `goal` scope / `goal_progress` intent and capabilities schema v13.

A merge to `main` is source state only. It does not prove deployment, production migration execution, configured provider behavior, worker scheduling, physical-device behavior, editorial publication or release activation.

## Authentication, sessions and ownership

The backend owns account/session/device authority. Client payloads do not choose ownership identifiers.

Core rules:

- every user-owned query/mutation is authenticated and user-scoped;
- refresh tokens are stored only as hashes;
- session/device ownership checks remain explicit;
- provider tokens/credentials remain backend-only;
- remote-session/logout/account-deletion paths invalidate applicable server-owned device/provider state;
- current-password re-verification, where required, is bounded to the operation rather than minted as reusable authorization state.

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

Required invariants include stable entity IDs, schema-versioned payloads, ISO timestamps, per-operation idempotency, authoritative server revisions, tombstones, persisted conflicts, ownership enforcement and deterministic retry/replay behavior.

Source-level hardening is complete for current contracts. Physical standalone-runtime and real second-device conflict/reconciliation evidence remain operational tasks.

Canonical Knowledge content introduced by Phase 18 is **not** another private fitness sync entity family. It is shared backend-authoritative content. Future user learning state requires its own reviewed account ownership/deletion/export/privacy contract.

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

Implemented backend categories include:

- deterministic Nutrition review/metrics and structured strategy proposal/confirmation;
- deterministic Strength review/metrics and structured strategy proposal/confirmation;
- deterministic Safety & Recovery review;
- read-only Combined Review and Combined Proposal with effective Safety-capped Strength;
- persisted run history/provenance/trust state;
- Phase 15 read-only question orchestration with minimal scopes and minimized evidence;
- confirmed structured Labs question evidence;
- Phase 17 bounded goal-progress question evidence and capabilities v13.

Question architecture:

`question → minimal structured route → only approved user-scoped contexts → minimized evidence → strict structured answer`.

Goal-only evidence reads the existing fitness profile, bounded weight history and bounded completed-session history. It does not widen into food logs/workout sets or expose notes/session payloads. Current server goal training-day evidence is UTC-day bucketed; no server-side user timezone authority exists yet.

Deterministic workers own authoritative calculations and hard guardrails. Provider-backed structured-model execution is server-only and capability-gated. Automatic application is prohibited and hidden chain-of-thought is never persisted.

## Phase 18 Knowledge & Learning baseline

Phase 18 is an approved successor product domain. The backend will own canonical shared educational content and the editorial publication boundary.

Cross-repository architecture: mobile `docs/architecture/phase18-knowledge-learning-system.md`.
Backend foundation: `docs/architecture/knowledge-content-foundation.md`.

Reviewed product loop:

`bounded user evidence → deterministic Coach finding → allowlisted Knowledge mapping → canonical article → validated quiz → informational learning state`.

Reviewed editorial pipeline:

`topic → curated evidence pack → AI-assisted draft → claim extraction → claim/source verification → quiz generation → quiz validation/review → explicit published article version`.

### Permanent Knowledge rules

- no Knowledge gamification: no XP, levels, streaks, badges, leaderboards, ranks, reward loops or punishment mechanics;
- canonical scientific/educational articles are generated/reviewed ahead of end-user consumption rather than invented live and treated as canonical;
- model/provider output alone is never publication authority;
- published article versions are stable and material factual changes create a new version;
- every material factual claim must remain traceable to reviewed source records;
- quiz items bind to exact article versions and reviewed claims; ambiguous answer keys fail closed;
- Tier-3 Labs/medical-adjacent education requires human review and never grants diagnosis/treatment/prescribing authority;
- canonical article/source/claim/quiz records contain no private user evidence;
- raw Labs documents/extraction drafts/provider payloads remain outside ordinary Knowledge generation/recommendation context;
- future Coach→Learn selection uses typed findings + allowlisted mappings; a model may explain bounded relevance but not invent unpublished canonical content;
- reading/testing never automatically mutates workouts, nutrition, goals, Labs, recovery or safety state;
- later outcome changes are not attributed causally to reading.

### P18-A current source direction

The first source package creates `src/modules/knowledge/` with strict `knowledge-v1` Zod contracts for concepts, sources, claims, article versions and quiz items plus deterministic publication eligibility.

The contract package intentionally precedes persistence/provider/API work. Before a schema migration is added, P18-A must define:

- stable concept/article/source identity and uniqueness;
- immutable article-version semantics;
- claim/source and quiz/claim relationships;
- editorial ownership/authorization;
- publication/deprecation transitions;
- editorial-only versus end-user published DTO fields;
- indexing and bounded reads;
- technical data inventory/privacy/export classification.

## Labs / Analyses baseline

Labs is a private server-authoritative domain separate from private revisioned `AppState` sync.

Backend source includes:

- owner-scoped lab documents, extraction drafts, confirmed results and processing jobs;
- private upload/provider seams that fail closed when unavailable;
- review-before-confirmation;
- confirmed marker reads and history;
- panel comparison using descriptive classification movement only;
- confirmed-document interpretation context, bounded structured output and audit/provenance;
- account deletion/privacy/export lifecycle controls;
- bounded confirmed structured Labs question evidence inside the ordinary Coach read-only boundary.

Provider-backed storage/OCR/model execution remains capability-gated. The Labs → Coach/model contract is confirmed-structured-facts-only: raw document bytes, OCR/full extracted text, object-storage internals and provider payloads are prohibited at that boundary and unknown contract fields fail closed. See `docs/architecture/labs-model-exposure-policy.md`.

The same raw-document exclusion applies to ordinary Phase 18 Knowledge generation/recommendation.

No reviewed Labs or Knowledge contract authorizes diagnosis, emergency triage, prescribing, medication/supplement dosing or causal clinical claims.

## Push delivery baseline

Backend source owns authenticated push-registration state by account/session device and a durable provider-neutral delivery outbox/worker boundary.

Source-level behaviors include:

- authenticated persistent device registration;
- provider-token/account handoff and lifecycle cleanup;
- durable idempotent outbox jobs;
- claim/lease semantics and stale-worker fencing;
- bounded retry/backoff;
- injected APNs/FCM transport contracts;
- invalid-token handling and credential-rotation race protection;
- transactional eligible Story interaction enqueue/cancellation and preference convergence.

Real external APNs/FCM delivery remains separately gated by configured staging material, provider evidence, native permission/token behavior and deliberate deployment/rollout. Source support is not activation evidence.

## Social, Stories and managed media baseline

Social, Stories and managed media are server-authoritative domains separate from private revisioned sync.

The backend owns authenticated profile/relationship/feed/Story/notification/report state, moderation boundaries, managed-media lifecycle, Story visibility, Close Friends, viewer activity, replies, Archive/Highlights and interaction lifecycle.

Provider-backed moderation, classifier, OCR, storage and delivery capabilities remain environment-dependent and fail closed when required dependencies are not configured.

Raw provider payloads, secrets, private object keys, hidden prompts and hidden reasoning must not cross public contracts.

## Isolated staging / Phase 14 evidence

The isolated Hermes staging topology remains separate from production and supports bounded evidence work.

Retained evidence established:

- loopback-only staging backend ingress;
- staging PostgreSQL without public host exposure;
- dedicated staging state/networking;
- `/health` success;
- Labs readiness fail closed without configured storage/model prerequisites;
- a bounded synthetic Stories account/auth/account-deletion lifecycle;
- credential-blind prerequisite probes showing missing staging-only Labs storage/Gemini and Push APNs/FCM material.

Remaining Phase 14 gates are external/provider/device-oriented:

- staging-only HTTPS S3-compatible storage + Gemini material for configured Labs evidence;
- staging-only APNs/FCM material for Push provider evidence;
- signed physical-device/native evidence for Push, Steps and Labs;
- remaining mobile/device Stories evidence;
- deliberate deployment/production rollout only when separately warranted.

Phase 18 source work proceeds independently and does not relax these controls.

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

Phase 18 follows the same layering. Editorial model adapters remain behind provider-neutral application interfaces; publication rules belong in deterministic domain/application workers, not route handlers or provider prompts.

## Backend authority and privacy

The backend owns:

- authentication, sessions, devices and account ownership;
- synchronized revisions, conflicts, tombstones and idempotency;
- Coach context/orchestration/validation/persistence/confirmation;
- provider credentials and provider calls;
- Social, Stories and managed-media authority;
- Labs server authority;
- canonical shared Knowledge content and editorial publication state;
- account deletion and durable recovery receipts;
- technical data inventory, retention and export-source policy.

Ownership identifiers from client payloads are never trusted as authority.

Shared Knowledge content must not absorb private user evidence. Future account-scoped learning state must explicitly define deletion/export/privacy behavior before persistence ships.

Source controls do not by themselves prove provider deletion, backup expiry, CDN invalidation, worker scheduling, deployed-route activation, secure export delivery, editorial quality or legal compliance.

## Current reference surfaces

Use these checked references rather than reconstructing contracts from old mobile copies:

- `docs/api-reference.md` — current literal Fastify route inventory;
- `docs/data-model.md` — current exported Drizzle schema/table inventory and ownership map;
- `docs/architecture/README.md` — focused architecture index;
- `docs/architecture/knowledge-content-foundation.md` — Phase 18 P18-A backend boundary;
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

A pull request that changes supported routes, exported schema keys, data ownership, privacy classification, source-completion state, provider gates, Knowledge publication semantics or deployment boundaries must update the corresponding canonical reference in the same change.

Do not recreate backend architecture/API/database copies inside the mobile repository. Do not copy the detailed baseline into status, handoff or roadmap files; link to this document and record only the delta/current action there.
