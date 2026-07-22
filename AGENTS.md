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

Production API domain:
- `https://api.peptonio.com`

The mobile application is offline-first and synchronizes incrementally with this backend.

## Required workflow

Before changes:
1. Read `AGENTS.md` once per working session.
2. Read `README.md` and only the relevant architecture/deployment documents.
3. Inspect existing routes, services, repositories, schemas, and tests before adding parallel abstractions.
4. Make small, targeted changes.
5. Preserve compatibility with the released mobile client unless the task explicitly includes a coordinated contract migration.

After TypeScript changes, run:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

For schema changes, also generate and inspect a Drizzle migration. Never use destructive database reset commands against production data.

## Layering

Use this dependency direction:

```text
routes
→ application/services
→ repositories
→ Drizzle/database
```

Cross-cutting plugins may provide authentication, database access, logging, CORS, and error handling.

Routes should:
- parse input with Zod;
- authenticate/authorize;
- invoke an application service;
- return a versioned DTO.

Routes must not contain provider-specific LLM prompts, business calculations, SQL queries, or orchestration logic.

## API and contract rules

- Use explicit versioned routes for authenticated product APIs, normally under `/v1`.
- Validate request bodies, params, query strings, and external provider responses.
- Do not expose raw FatSecret, Open Food Facts, or future AI provider responses to the mobile client.
- Do not return secrets, internal stack traces, hidden prompts, or chain-of-thought.
- Preserve stable error codes and typed failure states.
- Use idempotency keys for retryable write workflows.
- Use ISO timestamps and stable UUIDs.

## Authentication and ownership

- Every user-owned query and mutation must be scoped by the authenticated `userId`.
- Never accept `userId`, `ownerId`, or `accountId` from an untrusted payload as ownership authority.
- Access and refresh token secrets must remain backend-only.
- Refresh tokens are stored only as hashes.
- Preserve device/session ownership checks.

## Synchronization

The backend contains a revision-aware sync foundation. Extend it incrementally.

Required properties:
- idempotent operation processing;
- user/device ownership checks;
- persisted server revisions;
- explicit conflict records;
- deletion/tombstone support;
- entity-specific adapters;
- bounded payload sizes;
- schema-versioned payloads.

Do not treat every entity as `weightHistory`. Each synchronized entity must have an explicit contract, repository behavior, and tests.

Target entity order:
1. weight history;
2. workout sessions and normalized workout sets;
3. food entries and nutrition targets;
4. body measurements;
5. training programs and templates;
6. recovery check-ins and fitness profile data.

## AI Trainer invariant

The AI Trainer must use this architecture:

```text
Fastify endpoint
→ Coach Orchestrator
→ narrowly scoped Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL through Drizzle
```

A single monolithic LLM prompt is prohibited.

Required subagent roles:
- Nutrition Agent
- Strength & Volume Agent
- Safety & Recovery Agent

All subagents must return strictly typed, versioned Zod structured outputs.

### Deterministic-first rule

Authoritative calculations and hard limits belong in pure TypeScript workers, not in an LLM.

Workers own:
- BMR/TDEE calculations when sufficient inputs exist;
- macro calorie reconciliation using `4 * protein + 4 * carbs + 9 * fat`;
- tonnage and volume calculations;
- estimated 1RM calculations;
- progression deltas;
- configured volume-increase limits;
- injury/limitation movement restrictions;
- final hard guardrail approval.

LLMs interpret validated facts and propose strategies. They do not override deterministic workers.

### Orchestration order

Preferred sequence:
1. authenticate and authorize;
2. build a minimal, purpose-specific context from PostgreSQL;
3. detect missing required data and return `needs_input` when necessary;
4. run deterministic metrics workers;
5. run eligible specialized agents, parallelizing only independent calls;
6. validate every structured output with Zod;
7. run deterministic proposal validators;
8. retry invalid agent output with typed validation issues, using a bounded retry count;
9. run Safety & Recovery review over validated Nutrition/Strength proposals;
10. run final hard guardrails;
11. persist the run, outputs, validation report, versions, latency, and token usage;
12. return a versioned DTO.

### Provider isolation

Model providers must be accessed through an internal abstraction such as `StructuredModelClient`.

Provider-specific SDKs, model IDs, request payloads, and prompts must not leak into:
- Fastify routes;
- domain contracts;
- deterministic workers;
- mobile DTOs.

No AI provider secret may be committed or exposed to the Expo application.

### Retry policy

- Retry only bounded, recoverable failures.
- Structured-output validation retries should normally be capped at three attempts total.
- Minor deterministic rounding differences may be normalized locally.
- Material validation failures must be returned to the agent as typed issues.
- After the final invalid attempt, persist and return a typed `rejected` or `failed` state.
- Never create an unbounded agent loop.

### Persistence and observability

Persist:
- run status;
- request type;
- input/context schema version;
- output schema version;
- prompt version;
- policy version;
- provider and model identifier;
- structured outputs;
- validation errors;
- retry attempt count;
- latency;
- token usage;
- final DTO or typed failure;
- input snapshot hash where appropriate.

Do not persist hidden chain-of-thought. Store only structured outputs, concise machine-readable reasons, and operational metadata.

## AI implementation order

Do not connect a real model provider first.

Required order:
1. stabilize synced fitness data contracts;
2. normalize workout sets and RPE data;
3. add fitness profile, limitation, and recovery schemas;
4. implement deterministic analytics workers with tests;
5. implement `coach_runs` persistence and job states;
6. implement the Orchestrator with fixture/mock agents;
7. validate bounded retries and failures;
8. connect Nutrition Agent as the first real provider-backed vertical slice;
9. connect Strength & Volume after adequate workout history exists;
10. add Safety & Recovery review and combined output.

## Background execution

Multi-agent runs should use a persisted job model rather than keeping a mobile HTTP request open for the entire workflow.

Preferred API shape:

```text
POST /v1/coach/runs
→ 202 { runId, status: "queued" }

GET /v1/coach/runs/:runId
→ queued | running | completed | rejected | failed
```

A durable external queue may be introduced later when scale requires it. The initial implementation may use a database-backed job state, but job recovery and duplicate execution behavior must be explicit.

## Safety scope

The product may provide fitness and nutrition planning support. Do not implement diagnosis, emergency triage, prescription decisions, pharmacology protocols, hormone/SARM guidance, or medication dosing as AI Trainer behavior.

Safety outputs must distinguish:
- hard block;
- needs user input;
- reduce/modify recommendation;
- informational caution.

Unknown data must remain unknown. Do not infer injuries, medical conditions, age, sex, or contraindications that are absent from the stored profile.

## Database rules

- Prefer typed columns for frequently queried analytics fields.
- Use JSONB only for genuinely variable/versioned payloads, not as a substitute for core relational modeling.
- Workout analytics should use normalized session/exercise/set records.
- Every user-owned table needs a user index and ownership-safe repository methods.
- Schema migrations must be forward-safe and reviewed before deployment.

## Deployment and secrets

- Never commit `.env` or `.env.production`.
- Keep PostgreSQL and backend ports private behind Caddy.
- Do not run `docker compose down -v` for routine deployments.
- Do not delete or overwrite production environment files.
- FatSecret, Open Food Facts configuration, and future AI provider credentials remain backend-only.
- Preserve `/health` and container health checks.
