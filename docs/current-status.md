# Smart Fitness Backend Current Status

Updated: 2026-08-20

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the short current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current verified `main`: `71598d6c501a1b49b5073b57738a9576f7eb58b1` (#296);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- canonical cross-repository roadmap: mobile `docs/implementation-plan.md`.

A merge to `main` is source state only. It does not prove deployment, production migration execution, configured provider behavior, physical-device behavior, editorial publication or release activation.

## Current state

- **Coach questions:** authenticated read-only `/v1/coach/questions` uses minimal structured routing, minimized evidence and strict structured answers. Reviewed scopes include Strength, Nutrition, Safety/Recovery, confirmed structured Labs and bounded goal-progress evidence.
- **Labs / Push / Stories:** reviewed source/runtime preparation remains intact. Remaining provider/native/device/deployment evidence stays externally gated.
- **Admin v4:** backend #295 is merged. The private read-only admin surface includes privacy-safe Social and Delivery & Sync operational views.
- **Admin v5-v12:** backend #305 is the active consolidated read-only admin package. It adds Product Analytics, Operations Center, count-only account support, server-side user activity filters, Catalog & Cache operations, Social media governance, Security & Access, and expanded Delivery/Notifications/Sync telemetry.
- **Phase 17:** first reviewed Goals & Planning scope remains source/CI-complete.
- **Phase 18 P18-A:** canonical relational Knowledge persistence, immutable localized versions and authenticated fail-closed published reader merged through backend #285.
- **Phase 18 P18-B:** provider-neutral hardened editorial orchestration merged through backend #290; it remains preparation only and does not activate a provider or publish content.
- **Phase 18 P18-C:** mobile Library/reader merged through mobile #793.
- **Phase 18 P18-D:** hardened exact-version eligible quiz-bank authority and server-only answer evaluation merged through backend #294.
- **Phase 18 P18-E:** backend #296 is merged. Account-owned exact-version learning evidence, authenticated read/quiz-evaluation routes, refresh semantics, deletion/export/privacy coverage and permanent PostgreSQL validation are now part of backend `main`.
- **Phase 18 P18-F:** backend #306 is an independent open deterministic Coach → Learn selector workstream. It remains fail-closed and provider-neutral; host integration still requires trustworthy backend finding provenance.
- **Phase 18 P18-H:** backend #307 is an independent open reviewed learning-path workstream. It remains downstream of stable Knowledge reader/quiz/learning-state authority and is not merged at this checkpoint.

## Active Admin v5-v12 package

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch: `codex/admin-v5-v12-integration-2026-08-20`.

Current code head before this documentation-only checkpoint update:

`fe3e0e39ea28c83520d107fd9a8c0b3fbb7d7a7d`

The package preserves the browser → Next.js BFF → backend boundary and remains read-only. It adds only aggregate or count-bounded operational surfaces and excludes private domain payloads, token/reset hashes, push tokens, provider payloads, authored Social content, Labs document contents and other sensitive per-user evidence.

Dependency/security hardening in the package includes:

- committed root and `admin-console/` npm lockfiles;
- deterministic `npm ci` validation for both graphs;
- permanent production-only and full dependency audit gates;
- patched `find-my-way` and `fast-uri` resolution;
- a patched `esbuild` override for stable Drizzle tooling without moving to the Drizzle v1 release-candidate line;
- zero-vulnerability npm audit evidence for both generated dependency graphs at the time the locks were refreshed.

The admin BFF also fixes the normal access-token-expiry lifecycle: a missing/expired 15-minute access cookie may use the still-valid refresh cookie for one bounded rotation instead of forcing an unnecessary login. Invalid/forbidden session authority still clears the admin cookies, while transient upstream failures do not opportunistically destroy otherwise valid session state.

An exact-head Vercel preview for `fe3e0e39...` completed the Next.js production build and TypeScript validation successfully. This is preview evidence only and does not activate production.

Required source acceptance remains:

1. Backend CI;
2. Backend PostgreSQL CI;
3. Account Deletion Receipt CI;
4. admin-console Vercel preview production build.

Do not merge #305 solely because source validation is green: merging this admin branch to `main` triggers the configured Vercel production deployment and therefore remains an explicit production-affecting action.

## Admin v5-v12 authority boundaries

- console stays read-only;
- browser never receives backend credentials or stores access/refresh tokens in JavaScript-accessible storage;
- every `/v1/admin/*` backend route stays behind the shared fail-closed admin gate;
- admin activation requires `ADMIN_CONSOLE_ENABLED=true` plus the exact configured admin-email allowlist;
- user/session/reset mutation, notification send/read mutation, export cleanup/grant mutation, push retry/token mutation, sync conflict resolution, moderation actions, legal-hold changes, catalog edits, feature flags, canonical editorial publication and subscription changes remain outside this package;
- no database-backed RBAC or admin audit authority is introduced opportunistically;
- no backend deployment, production activation, production migration execution or credential change is authorized by source completion.

## Next execution order

1. Finish exact-head validation of #305 without weakening the permanent Hermes CI policy.
2. If `main` advances before #305 becomes ready, rebuild/sync the branch from exact current `main`, preserve both Admin and Knowledge route/documentation inventories, and revalidate any changed code head.
3. Mark #305 ready for review only after the required source gates are satisfied and the branch remains mergeable; do not merge it without explicit production authorization.
4. Keep #306 and #307 independent of #305 unless current `main` or overlapping documentation/contracts require a deliberate sync.
5. Continue Phase 18 work from exact current `main`; do not fabricate backend finding provenance for P18-G and do not weaken the Knowledge publication/learning-state authority boundaries.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- schema inventory: [`docs/data-model.md`](data-model.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
