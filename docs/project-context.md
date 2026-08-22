# Smart Fitness Backend Project Context

Updated: 2026-08-22

## Role and documentation contract

This repository is the production server authority for Smart Fitness.

Repositories:

- backend: `ivangemini/smart-fitness-backend`;
- mobile: `ivangemini/smart-fitness-app`;
- production API: `https://api.peptonio.com`.

This file is stable backend architecture/orientation. **Live branch heads, commit SHAs, open/merged PR state and CI status come from Git/GitHub.** The last verified mutable product/workstream checkpoint belongs in `docs/current-status.md`; continuation state belongs in `docs/handoffs/latest.md`; cross-repository forward sequencing belongs in mobile `docs/implementation-plan.md`.

Exact code, migrations, schemas, tests and current Git history override stale prose.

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

Routes authenticate/authorize, validate trust-boundary inputs and invoke application services. SQL, provider prompts and business calculations do not belong in route handlers.

## Authentication, sessions and ownership

The backend owns account/session/device authority. Client payloads do not choose ownership identifiers.

Core rules:

- every user-owned read/write is authenticated and user-scoped;
- refresh tokens are stored only as hashes;
- session/device ownership checks remain explicit;
- provider tokens/credentials remain backend-only;
- logout/account-deletion paths invalidate applicable server-owned session/device/provider state;
- operation-specific re-verification is not turned into reusable authorization proof.

## Revisioned fitness synchronization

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

Required invariants include stable IDs, schema-versioned payloads, ISO timestamps, idempotent operations, authoritative revisions, tombstones, persisted conflicts, ownership enforcement and deterministic retry/replay behavior.

Canonical Knowledge, account learning state, Labs, Social/Stories, managed media, auth/session/device state and Coach run authority are not additional private fitness-sync families.

## AI Coach authority

Required execution architecture:

```text
Fastify endpoint
→ Orchestrator
→ typed specialized Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL / Drizzle
```

Implemented categories include deterministic Nutrition, Strength and Safety/Recovery analysis; Combined review/proposals; persisted run/provenance/trust state; bounded read-only questions; confirmed structured Labs evidence; bounded goal-progress evidence; and explicit confirmation paths.

Permanent rules:

- deterministic calculations and hard guardrails live outside free-form model prompts;
- model/provider execution is backend-only and capability-gated;
- automatic application is prohibited;
- hidden chain-of-thought is never persisted;
- provider-specific payloads/IDs do not leak into public domain contracts.

## Knowledge & Learning authority

Knowledge & Learning is implemented as a backend-authoritative educational domain.

Reviewed loop:

`bounded user evidence → deterministic Coach finding → allowlisted Knowledge mapping → canonical article → validated quiz → informational learning state`

Editorial pipeline:

`topic → curated evidence → AI-assisted draft → claim/source verification → quiz validation/review → immutable published article version`

Permanent rules:

- no Knowledge XP, levels, streaks, badges, leaderboards, reward loops or punishment mechanics;
- model/provider output alone is never publication authority;
- published article versions are stable evidence boundaries;
- material factual claims remain traceable to reviewed sources;
- quizzes bind to exact article versions and reviewed claims and fail closed on ambiguous correctness;
- Tier-3 Labs/medical-adjacent content requires human review and remains non-diagnostic/non-prescriptive;
- canonical content contains no private user evidence;
- raw Labs documents/extraction drafts/provider payloads remain outside ordinary Knowledge generation/recommendation context;
- private learning state is account-owned server-authoritative state with explicit lifecycle semantics, outside fitness AppState sync;
- Coach → Learn selection is deterministic/allowlisted; model prose cannot select arbitrary canonical content;
- no approved mapping means no recommendation;
- reading/quiz completion never automatically mutates workouts, nutrition, goals, Labs, recovery or safety.

Focused architecture lives under `docs/architecture/knowledge-*.md` and Coach/Knowledge authority documents.

## Labs / Analyses

Labs is a private server-authoritative domain.

Backend authority includes owner-scoped documents, extraction drafts, confirmed results, processing jobs, review-before-confirmation, marker/history reads, bounded comparisons and account deletion/privacy/export lifecycle controls.

Provider-backed storage/OCR/model paths remain capability-gated and fail closed when unavailable. Ordinary Coach/Knowledge context may use only bounded confirmed structured facts; raw document bytes, full OCR text, object-storage internals and provider payloads are excluded.

No reviewed Labs/Knowledge contract authorizes diagnosis, emergency triage, prescribing or medication/supplement dosing.

## Social, Stories and managed media

Social, Stories and managed media are server-authoritative domains separate from private fitness sync.

Backend owns profile/relationship/feed/Story/notification/report state, visibility, Close Friends, viewer/reply/archive/highlight lifecycle and managed-media state. Provider-backed moderation/classification/OCR/storage capabilities remain gated and fail closed.

Raw provider payloads, secrets, private object keys, hidden prompts and hidden reasoning must not cross public/mobile contracts.

## Push delivery

Backend owns authenticated push-registration state and a durable provider-neutral outbox/worker boundary with idempotency, claim/lease semantics, bounded retry/backoff, invalid-token handling and session/account cleanup.

Source support does not prove real APNs/FCM delivery. Configured-provider plus physical-device evidence remains separate.

## Admin authority

Admin is a separate privileged server surface; ordinary authenticated users are never implicitly administrators.

The merged v5-v12 baseline provides privacy-bounded operational visibility through browser → Next.js BFF → backend. Any write authority must be explicit, permission-gated, auditable and reviewed as a separate control-plane contract.

Current/open Admin implementation state is intentionally kept out of this stable file; inspect live Git/GitHub plus `docs/current-status.md` before changing Admin routes, authorization, migrations or deployment behavior.

## Deployment and activation boundary

Source merge, Admin source deployment, backend restart, database migration execution, provider activation, worker scheduling and production smoke evidence are separate claims.

Deployment topology/rollback state can change; inspect exact current operations/deployment source and Git history before acting. Never infer permission to execute production migrations, restart services, change secrets or alter DNS from a source merge.

## External evidence boundary

Phase 14 source/runtime preparation does not substitute for external evidence. Remaining classes include configured Labs storage/model evidence, configured APNs/FCM evidence, signed HealthKit/Health Connect evidence and physical-device Push/Labs/Stories evidence.

## Reference surfaces

Use source-checked references instead of reconstructing contracts from historical prose:

- `docs/api-reference.md` — literal Fastify route inventory;
- `docs/data-model.md` — exported Drizzle schema/table inventory and ownership map;
- `docs/architecture/README.md` — focused architecture index;
- `docs/privacy/` — privacy/export/lifecycle contracts;
- `docs/operations/` — operational controls/recovery;
- `docs/deployment.md` — deployment composition;
- `docs/current-status.md` — last verified mutable checkpoint;
- `docs/handoffs/latest.md` — continuation state.

## Documentation hierarchy

When statements conflict:

1. exact code, migrations, schemas, tests and current Git/GitHub state;
2. focused architecture/privacy/operations/security/deployment contracts;
3. `docs/current-status.md` for the last verified mutable product/workstream checkpoint;
4. this stable backend project context;
5. `docs/handoffs/latest.md` for continuation state;
6. mobile `docs/implementation-plan.md` for cross-repository forward sequencing;
7. README and historical PR descriptions.

Permanent execution rules belong in `AGENTS.md`.

## Change discipline

A PR that changes routes, exported schema keys, data ownership, privacy classification, provider gates, Knowledge publication semantics, Admin authority or deployment boundaries must update the corresponding canonical reference in the same change.

Do not copy detailed backend architecture into the mobile repository; link to backend authority and record only cross-repository sequencing there.
