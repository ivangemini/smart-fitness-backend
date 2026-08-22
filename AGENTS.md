# Smart Fitness Backend — Agent Instructions

Updated: 2026-08-22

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

## Documentation and live-state authority

Read before changing code:

1. `AGENTS.md` — permanent execution and safety rules.
2. `docs/project-context.md` — stable backend/cross-repository architecture.
3. `docs/current-status.md` — last verified mutable product/workstream checkpoint.
4. `docs/handoffs/latest.md` — continuation checkpoint.
5. `README.md` — public repository entry point and supported API overview.
6. Mobile `docs/implementation-plan.md` — canonical cross-repository forward sequencing.
7. Relevant focused documents under `docs/architecture/`, `docs/privacy/`, `docs/operations/`, `docs/security/`, and `docs/deployment.md`.
8. When present on the exact current branch, `docs/agent/README.md` and the `agent:*` tooling are the backend navigation/impact/validation layer.

**Git/GitHub is the live authority for current branch heads, commit SHAs, open/merged PR state and CI status.** Do not trust a version-controlled SHA or “open PR” sentence as live state without re-checking GitHub.

Code, migrations, schemas, tests and exact Git history override stale prose. When a change materially alters architecture, supported contracts, roadmap status, active blockers, ownership, privacy, deployment boundaries or continuation state, update the relevant canonical documentation in the same pull request.

Do not create duplicate broad architecture files when focused canonical documents already exist. Use `docs/architecture/README.md` as the backend architecture index.

## Autonomous execution policy

Default to parallel-first autonomous execution and maximize useful completed roadmap work per pass.

- Partition approved work into independent workstreams and execute non-overlapping workstreams in parallel whenever safe.
- Prefer large coherent batches over micro-PRs or repeated tiny inspect/edit/test cycles. Closely related demonstrated fixes that share one contract should normally be implemented and validated together.
- CI, review latency or an external blocker on one PR blocks only that PR. Continue other independent approved work instead of ending the pass.
- Multiple simultaneous PRs are allowed when their changed files, migrations, API contracts and generated artifacts do not overlap or depend on unmerged behavior.
- Do not stop merely to report progress while another safe, approved roadmap task is executable. Continue until available work is exhausted or a genuine authorization, product-decision, dependency, conflict or environment blocker is reached.
- After a dependency merges, rebase or rebuild dependent work from exact current `main` and revalidate the exact resulting head before merge.
- Run validation at meaningful batch boundaries rather than after every microscopic edit, while preserving all required authoritative gates before merge.
- Mobile and backend work may proceed concurrently when contracts are independent. Coordinated API/schema changes remain one dependency-aware workstream.
- Read-only audits and preparation may continue while CI is queued or running.
- Never manufacture refactors solely to keep busy. Work must remain roadmap-backed, source-demonstrated or necessary to unblock an approved package.

Parallel execution does not weaken safety, ownership, migration discipline, compatibility or merge quality. Exact-head required CI must pass before source completion/merge where policy requires it, and operational actions requiring explicit authorization remain prohibited.

## CI runner and Actions cost policy

This is a permanent cross-repository execution rule.

- Routine **Backend CI**, **Backend PostgreSQL CI**, and **Account Deletion Receipt CI** use `[self-hosted, linux, x64, hermes-backend-ci]`.
- Routine authoritative **Mobile CI** uses `[self-hosted, linux, x64, hermes-mobile-ci]`.
- Do **not** move routine validation to `ubuntu-latest` or another GitHub-hosted runner for convenience. A hosted fallback requires an explicit demonstrated Hermes outage or incompatibility and must be bounded to the affected validation.
- Do not run hosted and Hermes copies of the same authoritative gate in parallel.
- Preserve `concurrency.cancel-in-progress: true`, path filters and existing merge-push deduplication.
- Avoid unnecessary intermediate pushes after opening a PR because every new head may trigger a complete validation run.
- Never create temporary per-task GitHub Actions workflows when an existing permanent workflow or local/self-hosted execution can perform the work.
- Runner-cost optimization must not weaken validation: backend lint, formatting, build, production-config validation, full tests and relevant PostgreSQL suites remain required where applicable.
- Canonical backend runner policy: `docs/operations/ci-runner-policy.md`; mobile counterpart: `docs/architecture/mobile-ci-runner-policy.md`.

Assume this policy is active unless exact current Git history shows it was deliberately superseded.

## Required workflow

Before changes:

1. Inspect exact current `main` in both repositories.
2. Inspect open pull requests in both repositories.
3. Read the documentation source-of-truth set above.
4. Inspect existing routes, services, repositories, schemas, migrations and tests before adding abstractions.
5. Preserve released mobile compatibility unless the task includes a coordinated migration.
6. Branch independent workstreams from exact current `main`.
7. Avoid overlapping changed files/contracts across active PRs unless dependency coordination is explicit.
8. Keep each workstream coherent and bounded by a reviewable contract; do not split related work into artificial micro-batches.
9. If one workstream is waiting on CI/review/external dependency, continue another independent approved workstream.

After TypeScript changes, run:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

For schema changes, generate and inspect a forward-safe Drizzle migration. Never reset or destroy production data.

Documentation-only changes do not require runtime test execution, but paths, links, baselines, active PR claims, supported entities and cross-repository claims must be verified. If current CI policy still schedules authoritative CI for a docs/agent change, exact-head CI remains the merge gate.

## File-size policy

Hand-written source and architecture files must remain at or below 500 physical lines.

- Extract cohesive contracts, workers, services, repositories, tests or documentation sections.
- Do not create generic abstractions solely to reduce line count.
- Keep every new hand-written file below the limit.
- Preserve dependency direction and public contracts.
- Generated migrations, lockfiles and packed artifacts are excluded.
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

Cross-cutting plugins may provide authentication, database access, logging, CORS and error handling.

Routes:

- parse request data with Zod;
- authenticate and authorize;
- invoke application services;
- return versioned DTOs.

Routes must not contain provider prompts, business calculations, SQL or orchestration logic.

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

Do not describe custom-exercise or meal-template sync as incomplete. Do not describe the backend as supporting only an older normalized subset.

Current hardening includes entity-specific validation/repositories, authenticated user/device ownership, server revisions/tombstones, idempotent processing, persisted conflicts, deterministic duplicate delivery, restart/retry preservation, source-level two-device conflict coverage, Nutrition-library PostgreSQL concurrency evidence and explicit conflict-resolution replay semantics.

Remaining sync validation can still be operational/physical, such as matching standalone-runtime offline restart/reconnect and real second-device conflict/reconciliation. Do not convert missing physical evidence into a source-completion claim.

Canonical Knowledge content and account learning state are **not** additional private revisioned fitness-sync families. Learning state is account-owned server-authoritative state with its own deletion/export/privacy/version semantics.

## AI Coach baseline

Implemented backend capabilities include:

- persisted Coach runs and specialized agent runs;
- deterministic Nutrition metrics/review and structured Nutrition Strategy;
- revision-safe Nutrition Strategy confirmation;
- deterministic Strength review/metrics and structured Strength Strategy;
- revision-safe Strength confirmation into a new workout template;
- deterministic Safety & Recovery context/review;
- read-only Combined Review;
- Combined Proposal with effective Safety-capped Strength;
- separate explicit Strength-template and Nutrition-target confirmations;
- immutable run history, provenance, before/after summaries, trust state and privacy-safe coverage;
- authenticated read-only Coach question routing through minimum approved scopes/minimized evidence;
- confirmed structured Labs question evidence;
- bounded goal-progress question evidence;
- provider-neutral `StructuredModelClient` and feature-gated provider adapters.

Provider activation is environment-dependent and disabled/unavailable by default unless exact environment/runtime evidence proves otherwise. Do not infer production activation from source capability.

Automatic application is prohibited.

## Knowledge & Learning baseline

Phase 18 Knowledge & Learning is an implemented backend-authoritative educational domain for the reviewed P18-A through P18-H scope. There is no approved P18-I by default.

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
- Coach→Learn recommendation selection is deterministic and allowlisted from typed Coach findings; models may explain bounded relevance but cannot publish or choose arbitrary canonical content;
- no approved `findingCode → articleId` mapping means no Learn recommendation;
- private learning state is account-owned server-authoritative informational state (`unseen`, `read`, `understood`, `refresh_useful`) with explicit ownership/deletion/export/privacy/version semantics;
- reading or quiz completion must not automatically mutate workouts, nutrition, goals, Labs, recovery or safety state;
- do not claim later fitness/health changes were caused by reading an article.

Do not resurrect completed P18-A foundation gates as future instructions. New schema, provider, publication, recommendation or learning-state work requires a newly reviewed requirement/contract rather than an invented P18-I.

## API and contract rules

- Use explicit versioned authenticated routes under `/v1` where authentication is required; public/shared content routes must still be explicit/versioned and publish-state filtered.
- Validate request body, params, query and external provider responses.
- Do not expose raw food-provider, model-provider, moderation, classifier, OCR, storage, evidence/search or email responses.
- Do not return secrets, internal stack traces, hidden prompts or chain-of-thought.
- Preserve stable error codes and typed failure states.
- Use idempotency keys for retryable writes.
- Use stable UUIDs and ISO timestamps.
- Reject unknown critical fields at trust boundaries rather than silently stripping them.
- Knowledge end-user DTOs must exclude editorial drafts, internal review notes, provider metadata and publication diagnostics.

## Authentication and ownership

- Scope every user-owned query and mutation by authenticated `userId`.
- Never accept `userId`, `ownerId` or `accountId` from an untrusted payload as ownership authority.
- Access and refresh signing secrets remain backend-only.
- Refresh tokens are stored only as hashes.
- Preserve device and session ownership checks.
- Current-password re-verification must occur inside the same bounded invocation when required; do not create reusable authorization proofs.

Shared canonical Knowledge content is not user-owned. Editorial/admin mutations require explicit reviewed administrative authorization; ordinary authenticated users are never implicitly admins/editors.

## Synchronization invariants

Required properties:

- idempotent operation processing;
- user/device ownership checks;
- persisted server revisions;
- explicit conflict records;
- deletion/tombstone support;
- entity-specific adapters;
- bounded payload sizes;
- schema-versioned payloads;
- deterministic duplicate-delivery behavior.

Each synchronized entity requires an explicit contract, repository behavior, ownership tests, malformed-payload tests, deletion tests, round-trip tests and conflict tests.

Custom exercises must preserve canonical references used by workout templates, sessions, training programs and Coach contexts.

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

Workers own, where the corresponding input contract exists:

- BMR/TDEE;
- macro reconciliation using `4 * protein + 4 * carbs + 9 * fat`;
- tonnage/volume;
- estimated 1RM;
- progression deltas;
- volume/frequency limits;
- limitation movement restrictions;
- final hard guardrail approval.

Models interpret validated facts and propose strategies. They cannot override deterministic workers.

Knowledge follows the same principle: source allowlisting, claim/source traceability, risk-tier rules, quiz structure, finding→content mapping and final publication eligibility are deterministic/reviewed boundaries that a model cannot override.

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
11. Persist stage state, versions, validation, latency, token usage and snapshot hashes.
12. Return a versioned DTO.

### Provider isolation

Model/providers are accessed only through provider-neutral backend interfaces such as `StructuredModelClient`.

Provider SDKs, model IDs, payloads, prompts and secrets must not leak into routes, domain contracts, deterministic workers or mobile DTOs.

Provider activation requires explicit server-side configuration. Safe disabled defaults remain mandatory.

Knowledge editorial model/search/evidence providers follow the same isolation; no provider SDK/raw response becomes canonical Knowledge data.

### Retry policy

- Retry only bounded recoverable failures.
- Structured validation normally allows three attempts total.
- Normalize only trivial deterministic rounding differences.
- Return typed issues for material validation failures.
- Persist/return `rejected` or `failed` after the final attempt.
- Never create an unbounded loop.
- Do not retry ownership failures, missing required data, hard blocks, invalid scope, cancellation or non-transient provider configuration failures.

### Persistence and observability

Persist only the structured operational evidence required by the contract, such as run/stage status, request type, schema/prompt/policy versions, provider/model identifiers when used, structured output, validation issues, attempts, latency, token usage, final DTO/failure and input snapshot hash where relevant.

Do not persist chain-of-thought. Knowledge editorial generation may persist reviewed provenance/structured generation metadata, but never hidden reasoning or raw provider payloads as canonical content.

## Background execution

Multi-agent/provider-backed work that cannot safely complete in a bounded request uses persisted job state rather than holding a mobile request open indefinitely.

Preferred Coach shape:

```text
POST /v1/coach/runs
→ 202 { runId, status: "queued" }

GET /v1/coach/runs/:runId
→ queued | running | completed | needs_input | rejected | failed
```

Recovery, duplicate execution, cancellation and idempotency behavior must be explicit. Do not add a second generic job authority when an implemented domain already owns its job lifecycle.

## Safety scope

The product may provide fitness/nutrition planning support and reviewed educational material. Do not implement diagnosis, emergency triage, prescriptions, pharmacology, hormone/SARM protocols or medication dosing.

Safety outputs distinguish hard block, needs input, modify/reduce recommendation, informational caution and clear.

Unknown data remains unknown. Never infer absent injuries, conditions, age, sex or contraindications.

Knowledge material, including Labs education, does not grant clinical interpretation or treatment authority.

## Database rules

- Prefer typed columns for queried analytics/core identity fields.
- Use JSONB for genuinely variable/versioned payloads, not as a substitute for core relational modeling.
- Workout analytics use normalized session, exercise and set records.
- Every user-owned table needs user indexes and ownership-safe repository methods.
- Migrations must be forward-safe and reviewed before deployment.
- Technical data inventory/export-policy classification must be updated when tables or ownership semantics change.
- Knowledge article/version/source/claim/quiz identity and publication relationships remain relationally explicit; do not collapse them into one opaque JSONB blob.

## Privacy and export boundaries

Privacy work remains fail closed.

- Data-access export preparation/route composition remains disabled by default unless explicitly composed.
- Export sources must be ownership-safe, allowlisted, bounded and serialized from selected columns or strict parsers.
- Do not export raw database rows, secret fields, provider payloads, internal IDs, full idempotency keys, private object keys, hidden reasoning or mixed-policy internal data.
- Multi-surface assembly, archive generation, audit delivery, secure delivery, mobile UI, deployment and production activation are separate scopes.
- Product analytics, crash collection, performance telemetry, attribution and advertising tracking remain disabled until policy/consent/provider/persistence/disclosure/regional requirements are resolved.
- Shared canonical Knowledge content and private account learning state have distinct privacy/ownership semantics and must remain separately classified in technical data inventory/export policy.

## Deployment and secrets

- Never commit `.env` or `.env.production`.
- Keep PostgreSQL/backend ports private behind Caddy.
- Do not run `docker compose down -v` for routine deployment.
- Do not delete or overwrite production environment files.
- Provider credentials remain backend-only.
- Preserve `/health` and container health checks.

Do not perform or claim backend deployment, staging/provider activation, production migration execution, worker scheduling, destructive cleanup, credential changes, DNS changes or production activation unless explicitly requested.

Knowledge source/editorial capability does not imply provider activation, content activation or publication rollout.

## Release-state discipline

Always distinguish:

```text
source merged
≠ backend deployed
≠ migration executed
≠ provider configured
≠ worker scheduled
≠ content activated
≠ production behavior verified
```

Do not collapse these into “done” or “deployed”.

## Priority handling

Mutable priority order belongs in mobile `docs/implementation-plan.md`, backend `docs/current-status.md` and `docs/handoffs/latest.md`; exact live workstream state still comes from Git/GitHub.

Default order:

1. keep architecture, status, handoff and agent documentation accurate;
2. continue the currently approved roadmap package across independent safe workstreams;
3. keep provider-backed capabilities, analytics collection, export delivery and editorial generation fail closed until listed blockers/approvals are resolved;
4. preserve deterministic guardrails, authenticated ownership, explicit confirmation, publication evidence gates and mobile compatibility;
5. execute deployment, provider, lifecycle, physical-device and publication rollout evidence only within reviewed authorization boundaries;
6. while one workstream is blocked by CI/review/external dependency, continue another independent approved workstream instead of ending the pass.
