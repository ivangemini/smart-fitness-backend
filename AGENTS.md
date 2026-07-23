# Smart Fitness Backend — Agent Instructions

## Project

This repository is the production backend for `hon4olo/smart-fitness-app`.

Production stack:
- Node.js 22
- TypeScript
- Fastify
- PostgreSQL 16
- Drizzle ORM
- Zod
- Pino
- Docker Compose
- Caddy
- Vitest

Production API:
- `https://api.peptonio.com`

The mobile application is offline-first and synchronizes incrementally with this backend.

The cross-repository execution plan is maintained in the mobile repository at `docs/implementation-plan.md`.

## Required workflow

Before changes:
1. Read `AGENTS.md` once per working session.
2. Inspect current `main`; concurrent work may have landed.
3. Read `README.md` and only relevant architecture/deployment documents.
4. Read the cross-repository implementation plan when working on roadmap items.
5. Inspect existing routes, services, repositories, schemas, and tests before adding abstractions.
6. Preserve released mobile compatibility unless the task explicitly includes a coordinated migration.
7. Make small, targeted changes.

After TypeScript changes, run:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

For schema changes, generate and inspect a forward-safe Drizzle migration. Never reset or destroy production data.

## File-size policy

Hand-written source and architecture files should not exceed 500 physical lines.

Rules:
- when touching an oversized hand-written file, extract cohesive contracts, workers, services, repositories, tests, or documentation sections when safe;
- keep every new hand-written file at or below 500 lines;
- independent extractions may run in parallel branches when they do not overlap;
- preserve dependency direction and public contracts;
- do not create generic abstractions solely to reduce line count;
- lockfiles and generated migration artifacts are excluded from the limit;
- moved logic retains focused tests.

Current priority oversized files include:
- `docs/architecture/ai-coach.md`;
- `src/services/coach/nutrition-coach-orchestrator.ts`.

## Layering

Use this dependency direction:

```text
routes
→ application/services
→ repositories
→ Drizzle/database
```

Cross-cutting plugins may provide authentication, database access, logging, CORS, and error handling.

Routes:
- parse request data with Zod;
- authenticate and authorize;
- invoke application services;
- return versioned DTOs.

Routes must not contain provider prompts, business calculations, SQL, or orchestration logic.

## Current implementation status

### Revisioned sync

The backend has entity-specific ownership-safe sync for:
- weight history;
- normalized workout sessions and sets;
- custom workout templates;
- food entries;
- nutrition targets;
- fitness profiles;
- user limitations;
- recovery check-ins;
- typed body measurements;
- training programs.

Remaining synchronized entities:
- meal templates;
- custom exercises.

Remaining hardening includes restart/retry behavior, token refresh during synchronization, and two-device conflict coverage across every mutable entity. Do not describe body measurements or training programs as unsynchronized.

### AI Coach

Implemented:
- persisted Coach runs and agent runs;
- deterministic Nutrition metrics and review;
- structured Nutrition Strategy with bounded validation retries;
- revision-safe Nutrition Strategy confirmation;
- deterministic Strength review and metrics;
- structured Strength Strategy and guardrails;
- revision-safe Strength Strategy confirmation into a new workout template;
- deterministic Safety & Recovery context, readiness worker, review route, and persistence;
- read-only Combined Coach review with a deterministic final guardrail;
- provider-neutral `StructuredModelClient` and a feature-flagged OpenAI-compatible adapter;
- capability-gated mobile contracts.

Not yet complete:
- production provider activation is environment-dependent and must not be assumed from source code;
- model configuration naming should be provider-neutral with optional domain overrides;
- full Combined Strategy proposal composition is incomplete until its request/response contract, capability flag, deterministic final guardrail, strict mobile parser, and UI are merged together;
- meal-template and custom-exercise sync remain incomplete;
- the largest hand-written files still require focused decomposition;
- release readiness requires blocking full-regression CI and staging smoke tests.

Secure token storage is already implemented in the mobile client and remains a mobile native-build concern, not a backend storage change.

## API and contract rules

- Use explicit versioned authenticated routes under `/v1`.
- Validate request body, params, query, and external provider responses.
- Do not expose raw FatSecret, Open Food Facts, or model-provider responses.
- Do not return secrets, internal stack traces, hidden prompts, or chain-of-thought.
- Preserve stable error codes and typed failure states.
- Use idempotency keys for retryable writes.
- Use stable UUIDs and ISO timestamps.
- Reject unknown critical fields at trust boundaries rather than silently stripping them.

## Authentication and ownership

- Scope every user-owned query and mutation by authenticated `userId`.
- Never accept `userId`, `ownerId`, or `accountId` from an untrusted payload as ownership authority.
- Access and refresh signing secrets remain backend-only.
- Refresh tokens are stored only as hashes.
- Preserve device/session ownership checks.

## Synchronization

Required properties:
- idempotent operation processing;
- user and device ownership checks;
- persisted server revisions;
- explicit conflict records;
- deletion/tombstone support;
- entity-specific adapters;
- bounded payload sizes;
- schema-versioned payloads;
- deterministic duplicate-delivery behavior.

Do not treat every entity as weight history. Each synchronized entity needs an explicit contract, repository behavior, ownership tests, malformed-payload tests, deletion tests, round-trip tests, and conflict tests.

When adding custom-exercise sync, preserve canonical exercise references used by workout templates, sessions, training programs, and Coach contexts.

When adding meal-template sync, validate embedded food snapshots at the trust boundary and keep template identity separate from daily food-entry identity.

## AI Trainer invariant

Required architecture:

```text
Fastify endpoint
→ Coach Orchestrator
→ narrowly scoped typed Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL through Drizzle
```

A monolithic LLM prompt is prohibited.

Required subagent roles:
- Nutrition Agent
- Strength & Volume Agent
- Safety & Recovery Agent

Every subagent returns strictly typed, versioned Zod structured output.

### Deterministic-first rule

Authoritative calculations and hard limits belong in pure TypeScript workers.

Workers own:
- BMR and TDEE when inputs are complete;
- macro reconciliation using `4 * protein + 4 * carbs + 9 * fat`;
- tonnage and volume;
- estimated 1RM;
- progression deltas;
- volume and frequency limits;
- limitation movement restrictions;
- final hard guardrail approval.

Models interpret validated facts and propose strategies. They cannot override deterministic workers.

### Orchestration order

1. Authenticate and authorize.
2. Build minimal purpose-specific context from PostgreSQL.
3. Return `needs_input` for missing required data.
4. Run deterministic metrics workers.
5. Run eligible independent agents in parallel where safe.
6. Validate every structured output with Zod.
7. Run deterministic proposal validators.
8. Retry only bounded recoverable validation failures.
9. Run Safety & Recovery over validated proposals when the request type requires it.
10. Run final hard guardrails.
11. Persist stage state, versions, validation, latency, token usage, and snapshot hashes.
12. Return a versioned DTO.

### Provider isolation

Model providers are accessed only through `StructuredModelClient`.

Provider SDKs, model IDs, payloads, prompts, and secrets must not leak into:
- routes;
- domain contracts;
- deterministic workers;
- mobile DTOs.

Provider activation requires explicit server-side configuration. `COACH_MODEL_ENABLED=false` remains the safe default.

Prefer a provider-neutral default model setting with optional Nutrition, Strength, and Combined overrides. Do not require a Nutrition-named model variable to enable unrelated domains.

### Retry policy

- Retry only bounded recoverable failures.
- Structured validation normally allows three attempts total.
- Normalize only trivial deterministic rounding differences.
- Return typed issues for material validation failures.
- Persist and return `rejected` or `failed` after the final attempt.
- Never create an unbounded loop.

Do not retry ownership failures, missing required data, uncorrectable hard blocks, invalid scope, cancellation, or non-transient provider authentication/configuration failures.

### Persistence and observability

Persist:
- run and stage status;
- request type;
- context/input/output schema versions;
- prompt and policy versions;
- provider/model identifiers when a provider is used;
- structured output;
- validation issues;
- attempt count;
- latency;
- token usage;
- final DTO or typed failure;
- input snapshot hash where relevant.

Do not persist chain-of-thought. Store only structured results and concise audit metadata.

## Background execution

Multi-agent runs use persisted job state rather than keeping a mobile request open indefinitely.

Preferred shape:

```text
POST /v1/coach/runs
→ 202 { runId, status: "queued" }

GET /v1/coach/runs/:runId
→ queued | running | completed | needs_input | rejected | failed
```

Database-backed execution is acceptable initially, but recovery, duplicate execution, and idempotency behavior must be explicit.

## Safety scope

The product may provide fitness and nutrition planning support. Do not implement diagnosis, emergency triage, prescriptions, pharmacology, hormone/SARM protocols, or medication dosing.

Safety outputs distinguish:
- hard block;
- needs input;
- modify/reduce recommendation;
- informational caution;
- clear.

Unknown data remains unknown. Never infer absent injuries, conditions, age, sex, or contraindications.

## Database rules

- Prefer typed columns for queried analytics fields.
- Use JSONB for genuinely variable/versioned payloads, not as a substitute for core relational modeling.
- Workout analytics use normalized session/exercise/set records.
- Every user-owned table needs user indexes and ownership-safe repository methods.
- Migrations must be forward-safe and reviewed before deployment.

## Deployment and secrets

- Never commit `.env` or `.env.production`.
- Keep PostgreSQL and backend ports private behind Caddy.
- Do not run `docker compose down -v` for routine deployment.
- Do not delete or overwrite production environment files.
- Food-provider and model-provider credentials remain backend-only.
- Preserve `/health` and container health checks.

## Current priority order

1. Keep architecture and implementation-status documentation accurate.
2. Decompose `src/services/coach/nutrition-coach-orchestrator.ts` and split the oversized AI Coach architecture document without changing contracts.
3. Finish custom-exercise sync with canonical cross-entity references.
4. Finish meal-template sync with strict embedded-item validation.
5. Complete restart, retry, token-refresh, and two-device sync hardening.
6. Introduce provider-neutral model configuration and validate the provider in staging.
7. Complete Combined Strategy proposal composition without enabling automatic application.
8. Expose Combined Strategy only through a separate capability flag and coordinated strict mobile contract.
9. Make backend validation and cross-repository regression checks release-blocking.
10. Preserve deterministic guardrails and explicit user confirmation for every applying workflow.
