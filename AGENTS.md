# Smart Fitness Backend — Agent Instructions

## Repository role

This repository is the production backend for `ivangemini/smart-fitness-app`.

Production stack:

- Node.js 22;
- TypeScript;
- Fastify;
- PostgreSQL 16;
- Drizzle ORM;
- Zod;
- Pino;
- Docker Compose;
- Caddy;
- Vitest.

Production API: `https://api.peptonio.com`.

The mobile application is offline-first and synchronizes incrementally with this backend.

## Documentation source of truth

Read these documents before changing code:

1. `AGENTS.md` — permanent execution and safety rules.
2. `docs/project-context.md` — stable backend and cross-repository context.
3. `docs/current-status.md` — verified current repository and roadmap state.
4. `docs/handoffs/latest.md` — the latest continuation checkpoint.
5. `README.md` — public repository entry point and supported API overview.
6. Mobile `docs/implementation-plan.md` — canonical cross-repository execution plan.
7. Relevant focused documents under `docs/architecture/`, `docs/privacy/`, `docs/operations/`, `docs/security/`, and `docs/deployment.md`.

Code, migrations, tests, and exact Git history override stale prose. When a change materially alters architecture, supported contracts, roadmap status, active blockers, or continuation state, update the relevant documentation in the same pull request.

Do not create duplicate broad architecture files when focused canonical documents already exist. Use `docs/architecture/README.md` as the backend architecture index.

## Autonomous execution policy

Default to parallel-first autonomous execution and maximize useful completed roadmap work per pass.

- Partition approved work into independent workstreams and execute non-overlapping workstreams in parallel whenever safe.
- Prefer large coherent batches over micro-PRs or repeated tiny inspect/edit/test cycles. Closely related demonstrated fixes that share one contract should normally be implemented and validated together.
- CI, review latency, or an external blocker on one PR blocks only that PR. Continue other independent approved work instead of ending the pass.
- Multiple simultaneous PRs are allowed when their changed files, migrations, API contracts, and generated artifacts do not overlap or depend on unmerged behavior.
- Do not stop merely to report progress while another safe, approved, autonomous roadmap task is executable. Continue until available work is exhausted or a genuine authorization, product-decision, dependency, conflict, or environment blocker is reached.
- After a dependency merges, rebase or rebuild dependent work from exact current `main` and revalidate the exact resulting head before merge.
- Run validation at meaningful batch boundaries rather than after every microscopic edit, while preserving all required authoritative gates before merge.
- Mobile and backend work may proceed concurrently when contracts are independent. Coordinated API/schema changes remain one dependency-aware workstream.
- Read-only audits and preparation may continue while CI is queued or running.
- Never manufacture refactors solely to keep busy. Work must remain roadmap-backed, source-demonstrated, or necessary to unblock an approved package.

Parallel execution does not weaken safety, ownership, migration discipline, compatibility, or merge quality. Exact-head required CI must pass before source completion/merge where policy requires it, and operational actions requiring explicit authorization remain prohibited.

## CI runner and Actions cost policy

This is a permanent cross-repository execution rule, not a temporary optimization note.

- Routine **Backend CI**, **Backend PostgreSQL CI**, and **Account Deletion Receipt CI** use the backend repository-scoped Hermes runner class `[self-hosted, linux, x64, hermes-backend-ci]`.
- Routine authoritative **Mobile CI** uses its own repository-scoped Hermes runner class `[self-hosted, linux, x64, hermes-mobile-ci]`; sharing the same physical Hermes host does not make the two GitHub runner registrations or custom labels interchangeable.
- Do **not** move routine validation to `ubuntu-latest` or another GitHub-hosted runner for convenience, diagnostics, or ordinary PR work. A hosted fallback requires an explicit demonstrated Hermes outage or incompatibility and must be bounded to the affected validation.
- Do not run hosted and Hermes copies of the same authoritative gate in parallel.
- Preserve `concurrency.cancel-in-progress: true`, path filters, and existing merge-push deduplication.
- Avoid unnecessary intermediate pushes after opening a PR because every new head may trigger a complete validation run.
- Never create temporary per-task GitHub Actions workflows when an existing permanent workflow or local/self-hosted execution can perform the work.
- Runner-cost optimization must not weaken validation: backend lint, formatting, build, production-config validation, full tests, and relevant PostgreSQL suites remain required where applicable.
- The canonical backend runner contract is `docs/operations/ci-runner-policy.md`; the mobile counterpart is `docs/architecture/mobile-ci-runner-policy.md`.

When starting a new chat or agent session, assume this policy is active unless exact current Git history shows that it was deliberately superseded. Do not require the user to restate it.

## Required workflow

Before changes:

1. Inspect exact current `main` in both repositories.
2. Inspect open pull requests in both repositories.
3. Read the documentation source-of-truth set above.
4. Inspect existing routes, services, repositories, schemas, migrations, and tests before adding abstractions.
5. Preserve released mobile compatibility unless the task includes a coordinated migration.
6. Branch independent workstreams from exact current `main`.
7. Avoid overlapping changed files/contracts across active PRs unless dependency coordination is explicit.
8. Keep each workstream coherent and bounded by a reviewable contract, but do not split related work into artificial micro-batches.
9. If one workstream is waiting on CI/review/external dependency, continue another independent approved workstream.

After TypeScript changes, run:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

For schema changes, generate and inspect a forward-safe Drizzle migration. Never reset or destroy production data.

Documentation-only changes do not require runtime test execution, but paths, links, baselines, active PRs, supported entities, and cross-repository claims must be verified.

## File-size policy

Hand-written source and architecture files must remain at or below 500 physical lines.

- Extract cohesive contracts, workers, services, repositories, tests, or documentation sections.
- Do not create generic abstractions solely to reduce line count.
- Keep every new hand-written file below the limit.
- Preserve dependency direction and public contracts.
- Generated migrations, lockfiles, and packed artifacts are excluded.
- Moved logic retains focused tests.

Re-run the audit after major additions rather than assuming the current result remains true.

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

## Synchronization baseline

The backend has ownership-safe revisioned synchronization for:

- weight history;
- normalized completed workout sessions and sets;
- custom workout templates;
- food entries;
- nutrition targets;
- fitness profiles;
- user limitations;
- recovery check-ins;
- typed body measurements;
- training programs;
- custom exercises with canonical cross-entity references;
- meal templates with strict nested food snapshots;
- account-scoped Nutrition library items.

Do not describe custom-exercise or meal-template sync as incomplete. Do not describe the backend as supporting only the older normalized subset.

Current source hardening includes:

- entity-specific schema validation and repositories;
- authenticated user and device ownership;
- server revisions and tombstones;
- idempotent operation processing;
- persisted conflicts;
- deterministic duplicate delivery;
- restart/retry and token-refresh preservation on the coordinated mobile boundary;
- source-level two-device conflict coverage across mutable entities;
- PostgreSQL concurrency evidence for Nutrition library operations;
- explicit conflict-resolution serialization, rollback, and response-loss replay.

Remaining validation is operational and physical: matching standalone-runtime offline restart/reconnect and real second-device conflict/reconciliation.

Phase 18 canonical Knowledge content is shared backend-authoritative content, not another private revisioned fitness-sync entity family. Future user learning state requires a separately reviewed account ownership/deletion/export/privacy contract.

## AI Coach baseline

Implemented backend capabilities include:

- persisted Coach runs and specialized agent runs;
- deterministic Nutrition metrics and review;
- structured Nutrition Strategy with bounded validation retries;
- revision-safe Nutrition Strategy confirmation;
- deterministic Strength review and metrics;
- structured Strength Strategy with deterministic guardrails;
- revision-safe Strength confirmation into a new workout template;
- deterministic Safety & Recovery context and review;
- read-only Combined Review;
- Combined Proposal with effective Safety-capped Strength;
- separate explicit Strength-template and Nutrition-target confirmations;
- immutable run history, provenance, before/after summaries, trust state, and privacy-safe coverage;
- authenticated read-only Coach question routing through minimum approved scopes and minimized evidence;
- confirmed structured Labs question evidence;
- bounded goal-progress question evidence and capabilities v13;
- provider-neutral `StructuredModelClient` and feature-gated provider adapters.

Provider activation is environment-dependent and disabled or unavailable by default. Do not infer production activation from source capability.

Automatic application is prohibited.

## Knowledge & Learning baseline

Phase 18 Knowledge & Learning is an approved backend-authoritative educational domain.

Focused backend architecture: `docs/architecture/knowledge-content-foundation.md`.
Cross-repository product contract: mobile `docs/architecture/phase18-knowledge-learning-system.md`.

Permanent Knowledge rules:

- no Knowledge gamification: no XP, levels, streaks, badges, leaderboards, competitive ranks, reward loops or punishment mechanics;
- canonical educational articles are generated/reviewed ahead of end-user consumption, not invented live and treated as canonical per request;
- AI/model providers may assist drafting/verification only inside a reviewed editorial pipeline over approved evidence packs;
- provider/model output alone is never publication authority;
- published article versions are stable; material factual changes create a new version;
- every material factual claim requires reviewed source linkage before publication;
- quizzes bind to exact article versions and reviewed claim IDs; ambiguous answer keys fail closed;
- single-select v1 uses exactly four unique option identities and one valid referenced correct option;
- Tier-3 Labs/medical-adjacent educational content requires human review before publication and remains non-diagnostic/non-prescriptive;
- canonical article/source/claim/quiz data is shared content and must never contain private user evidence;
- raw Labs documents, extraction drafts and provider payloads remain outside ordinary Knowledge generation/recommendation context;
- future Coach→Learn recommendation uses typed deterministic findings + allowlisted content mappings; models may explain bounded relevance but cannot publish or select arbitrary unpublished canonical content;
- future learning state is informational (`unseen`, `read`, `understood`, `refresh_useful`) and needs explicit ownership/deletion/export/privacy/version semantics before persistence ships;
- reading or quiz completion must not automatically mutate workouts, nutrition, goals, Labs, recovery or safety state;
- do not claim later fitness/health changes were caused by reading an article.

P18-A starts provider-neutral with strict `knowledge-v1` contracts and a deterministic publication gate. Do not add a schema migration, public read route or provider adapter until the ownership/versioning/API/privacy design is reviewed in source and documented.

## API and contract rules

- Use explicit versioned authenticated routes under `/v1` where authentication is required; public/shared content routes must still be explicit/versioned and publish-state filtered.
- Validate request body, params, query, and external provider responses.
- Do not expose raw food-provider, model-provider, moderation, classifier, OCR, storage, evidence/search or email responses.
- Do not return secrets, internal stack traces, hidden prompts, or chain-of-thought.
- Preserve stable error codes and typed failure states.
- Use idempotency keys for retryable writes.
- Use stable UUIDs and ISO timestamps.
- Reject unknown critical fields at trust boundaries rather than silently stripping them.
- Knowledge end-user DTOs must exclude editorial drafts, internal review notes, provider metadata and publication diagnostics.

## Authentication and ownership

- Scope every user-owned query and mutation by authenticated `userId`.
- Never accept `userId`, `ownerId`, or `accountId` from an untrusted payload as ownership authority.
- Access and refresh signing secrets remain backend-only.
- Refresh tokens are stored only as hashes.
- Preserve device and session ownership checks.
- Current-password re-verification must occur inside the same bounded invocation when required; do not create reusable authorization proofs.

Shared canonical Knowledge content is not user-owned. Editorial mutations require a separately reviewed administrative/editorial authorization contract before they become remotely callable. Do not infer admin authority from ordinary authenticated users.

## Synchronization invariants

Required properties:

- idempotent operation processing;
- user and device ownership checks;
- persisted server revisions;
- explicit conflict records;
- deletion and tombstone support;
- entity-specific adapters;
- bounded payload sizes;
- schema-versioned payloads;
- deterministic duplicate-delivery behavior.

Each synchronized entity requires an explicit contract, repository behavior, ownership tests, malformed-payload tests, deletion tests, round-trip tests, and conflict tests.

Custom exercises must preserve canonical references used by workout templates, sessions, training programs, and Coach contexts.

Meal templates must validate embedded food snapshots at the trust boundary and keep reusable template identity separate from consumed food-entry identity.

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

- Nutrition Agent;
- Strength & Volume Agent;
- Safety & Recovery Agent.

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

Phase 18 follows the same principle: source allowlisting, claim/source traceability, risk-tier rules, quiz structure and final publication eligibility are deterministic/reviewed boundaries that an editorial model cannot override.

### Orchestration order

1. Authenticate and authorize.
2. Build minimal purpose-specific context from PostgreSQL.
3. Return `needs_input` for missing required data.
4. Run deterministic metrics workers.
5. Run eligible independent agents in parallel where safe.
6. Validate every structured output with Zod.
7. Run deterministic proposal validators.
8. Retry only bounded recoverable validation failures.
9. Run Safety & Recovery over validated proposals when required.
10. Run final hard guardrails.
11. Persist stage state, versions, validation, latency, token usage, and snapshot hashes.
12. Return a versioned DTO.

### Provider isolation

Model providers are accessed only through provider-neutral backend interfaces such as `StructuredModelClient`.

Provider SDKs, model IDs, payloads, prompts, and secrets must not leak into:

- routes;
- domain contracts;
- deterministic workers;
- mobile DTOs.

Provider activation requires explicit server-side configuration. Safe disabled defaults remain mandatory.

Phase 18 editorial model/search/evidence providers must follow the same isolation; no provider SDK or raw response becomes part of canonical Knowledge contracts.

### Retry policy

- Retry only bounded recoverable failures.
- Structured validation normally allows three attempts total.
- Normalize only trivial deterministic rounding differences.
- Return typed issues for material validation failures.
- Persist and return `rejected` or `failed` after the final attempt.
- Never create an unbounded loop.

Do not retry ownership failures, missing required data, hard blocks, invalid scope, cancellation, or non-transient provider configuration failures.

### Persistence and observability

Persist:

- run and stage status;
- request type;
- context, input, and output schema versions;
- prompt and policy versions;
- provider and model identifiers when used;
- structured output;
- validation issues;
- attempt count;
- latency;
- token usage;
- final DTO or typed failure;
- input snapshot hash where relevant.

Do not persist chain-of-thought. Store only structured results and concise audit metadata.

Knowledge editorial generation may persist reviewed provenance/structured generation metadata, but never hidden reasoning or raw provider payloads as canonical content.

## Background execution

Multi-agent runs use persisted job state rather than holding a mobile request open indefinitely.

Preferred shape:

```text
POST /v1/coach/runs
→ 202 { runId, status: "queued" }

GET /v1/coach/runs/:runId
→ queued | running | completed | needs_input | rejected | failed
```

Recovery, duplicate execution, cancellation, and idempotency behavior must be explicit.

Future Phase 18 editorial generation jobs should likewise use persisted bounded job state rather than long-held end-user requests, but exact job/storage design belongs to P18-B after P18-A persistence authority is established.

## Safety scope

The product may provide fitness and nutrition planning support and reviewed educational material. Do not implement diagnosis, emergency triage, prescriptions, pharmacology, hormone/SARM protocols, or medication dosing.

Safety outputs distinguish:

- hard block;
- needs input;
- modify or reduce recommendation;
- informational caution;
- clear.

Unknown data remains unknown. Never infer absent injuries, conditions, age, sex, or contraindications.

Knowledge material, including Labs education, does not grant clinical interpretation or treatment authority.

## Database rules

- Prefer typed columns for queried analytics/core identity fields.
- Use JSONB for genuinely variable or versioned payloads, not as a substitute for core relational modeling.
- Workout analytics use normalized session, exercise, and set records.
- Every user-owned table needs user indexes and ownership-safe repository methods.
- Migrations must be forward-safe and reviewed before deployment.
- Technical data inventory and export-policy classification must be updated when tables or ownership semantics change.

For Phase 18, do not collapse articles, versions, sources, claims and quiz identity into one opaque JSONB blob. Core shared identity/version/publication/query relationships should be relationally explicit before migration creation.

## Privacy and export boundaries

Privacy work must remain fail closed.

- Data-access export preparation and route composition remain disabled by default unless explicitly composed.
- Export sources must be ownership-safe, allowlisted, bounded, and serialized from selected columns or strict parsers.
- Do not export raw database rows, secret fields, provider payloads, internal IDs, full idempotency keys, private object keys, hidden reasoning, or mixed-policy internal data.
- Multi-surface assembly, archive generation, audit delivery, secure delivery, mobile UI, deployment, and production activation are separate scopes.
- Product analytics, crash collection, performance telemetry, attribution, and advertising tracking remain disabled until all policy, consent, provider, persistence, disclosure, and regional requirements are resolved.

Shared canonical Knowledge content and future private user learning state have different privacy/ownership semantics. Define them separately in technical data inventory/export policy before persistence ships.

## Deployment and secrets

- Never commit `.env` or `.env.production`.
- Keep PostgreSQL and backend ports private behind Caddy.
- Do not run `docker compose down -v` for routine deployment.
- Do not delete or overwrite production environment files.
- Provider credentials remain backend-only.
- Preserve `/health` and container health checks.

Do not perform or claim backend deployment, staging/provider activation, production migration execution, worker scheduling, destructive cleanup, credential changes, DNS changes, or production activation unless explicitly requested.

Phase 18 source contracts/editorial interfaces do not imply editorial provider activation or publication rollout.

## Priority handling

The mutable priority order belongs in mobile `docs/implementation-plan.md`, backend `docs/current-status.md`, and `docs/handoffs/latest.md`.

Default order:

1. keep architecture, status, and handoff documentation accurate;
2. continue the currently approved roadmap package across as many independent safe workstreams as practical;
3. keep provider-backed capabilities, analytics collection, export delivery and editorial generation fail closed until listed blockers/approvals are resolved;
4. preserve deterministic guardrails, authenticated ownership, explicit confirmation, publication evidence gates and mobile compatibility;
5. execute deployment, provider, lifecycle, physical-device and publication rollout evidence only within their reviewed authorization boundaries;
6. while one workstream is blocked by CI/review/external dependency, continue another independent approved workstream instead of ending the pass.
