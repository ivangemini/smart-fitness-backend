# Smart Fitness Backend Current Status

Updated: 2026-08-21

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the short current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current #305 base / backend `main`: `d705457ae36147bb65f110266da2dbceb880cc98`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Admin v5-v12 consolidation PR #305 is **source-ready / ready-for-review**;
- validated source head: `30ae283657b91bd5068303ef1d504c16a036ff62`;
- canonical cross-repository roadmap: mobile `docs/implementation-plan.md`.

A source-ready PR is not production authorization. Merging #305 to `main` triggers the configured Peptonio Admin Vercel production deployment and remains explicitly production-affecting.

## Current state

- **Coach questions:** authenticated read-only `/v1/coach/questions` uses bounded purpose-specific evidence and strict structured answers.
- **Labs / Push / Stories:** reviewed source/runtime preparation remains intact. Remaining provider/native/device/deployment evidence stays externally gated.
- **Admin v4:** backend #295 is merged. The private read-only admin surface includes privacy-safe Social and Delivery & Sync operational views.
- **Admin v5-v12:** #305 consolidates Product Analytics, Operations Center, count-only account support, server-side user activity filters, Catalog & Cache operations, Social media governance, Security & Access, and expanded Delivery/Notifications/Sync telemetry.
- **Phase 17:** P17-A through P17-D remain source/CI-complete; richer P17-E remains requirement-gated.
- **Phase 18:** P18-A through P18-H remain source/CI-complete for the reviewed scope. There is no approved P18-I.

## Phase 18 authority

The reviewed Coach → Learn mapping registry remains intentionally empty because no approved canonical `findingCode → articleId` mappings exist. Do not invent article IDs, placeholder UUIDs or provider-selected fallback lessons. This is a content/editorial activation gate, not unfinished runtime infrastructure.

## Admin v5-v12 source closure

PR #305 preserves the browser → Next.js BFF → backend boundary and remains read-only. Operational DTOs exclude private workout/nutrition/Coach/Labs/Social payloads, notification content, push tokens, reset/refresh hashes, media object keys, provider payloads and other sensitive per-user evidence.

Dependency/security/CI hardening includes:

- committed root and `admin-console/` npm lockfiles;
- deterministic `npm ci` validation for both graphs;
- production-only and full dependency audit gates;
- canonical Prettier validation;
- bounded BFF refresh-token rotation after normal access-cookie expiry;
- fail-closed invalid/forbidden session handling;
- removal of oversized `setup-node` npm cache restoration from the three permanent Hermes workflows after repeated ~899 MB restore stalls. Validation commands and required gates were not removed or weakened.

The formatting blocker was resolved by exact repository Prettier output at `cb7881db00ea0e3fe0aa0dd57a757bc30f6cb6b6`. A later backend TypeScript `exactOptionalPropertyTypes` failure was resolved by omitting absent `catalogQuery` instead of passing explicit `undefined`.

### Authoritative validation at `30ae283657b91bd5068303ef1d504c16a036ff62`

- Backend CI #2277 — **success**: workflow policy, dependency audits, lint, Prettier, backend TypeScript build, admin dependency audits, admin typecheck/build, production config, staging topology and full tests all passed.
- Backend PostgreSQL CI #708 — **success**: migrations, idempotency, schema, auth sessions, push logout/revocation/delivery, social API and sync correctness all passed.
- Account Deletion Receipt CI #622 — **success**.
- PR mergeability — **mergeable** against current `main`.
- unresolved review threads — **none**.
- PR state — **ready-for-review**, not merged.

### Vercel evidence

The exact-head GitHub Vercel status is externally blocked by the account/platform build-rate-limit (`upgradeToPro=build-rate-limit`), not by a source build failure.

The latest successful admin frontend deployment is READY deployment `dpl_DVYURhAaZePMjpzW1BPW4mLxyoay` at `cb7881db00ea0e3fe0aa0dd57a757bc30f6cb6b6`. Comparing that READY commit to validated source head `30ae283657b91bd5068303ef1d504c16a036ff62` shows no changes under `admin-console/`; later changes are CI/workflow, format-check script and backend-route only. Therefore the current admin-console source tree is identical to the READY preview, while the exact-head red signal is a Vercel quota/rate-limit condition.

## Admin authority boundaries

- console stays read-only;
- browser never receives backend credentials or stores access/refresh tokens in JavaScript-accessible storage;
- every `/v1/admin/*` backend route stays behind the shared fail-closed admin gate;
- admin activation requires the explicit feature flag plus exact configured admin-email allowlist;
- user/session/reset mutation, notification mutation, export mutation, push retry/token mutation, sync conflict resolution, moderation actions, legal-hold changes, catalog edits, feature flags, canonical editorial publication and subscription changes remain outside this package;
- no database-backed RBAC or new admin write authority is introduced opportunistically.

## Next backend execution order

1. Keep #305 source-ready and unmerged until separate explicit production authorization is given.
2. Do not make further admin source changes solely to obtain another Vercel preview while the platform rate limit is active; the unchanged admin tree already has READY build evidence.
3. If production authorization is later given, re-check the current PR head/base, required checks and production boundary immediately before merge.
4. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears; do not invent P18-I.
5. Continue independent Phase 14 provider/native/device evidence when external prerequisites are available.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- schema inventory: [`docs/data-model.md`](data-model.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
