# Smart Fitness Backend Current Status

Updated: 2026-08-21

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the short current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current #305 base / backend `main`: `d705457ae36147bb65f110266da2dbceb880cc98`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Admin v5-v12 consolidation PR #305 is **source-ready / ready-for-review**;
- current source-bearing acceptance head: `513df1d5d1b2a21597cc15257a3080811cf25c16`;
- any later documentation-only closure commit does not change the validated runtime/admin source tree;
- canonical cross-repository roadmap: mobile `docs/implementation-plan.md`.

A source-ready PR is not production authorization. Merging #305 to `main` triggers the configured Peptonio Admin Vercel production deployment and remains explicitly production-affecting.

## Current state

- **Coach questions:** authenticated read-only `/v1/coach/questions` uses bounded purpose-specific evidence and strict structured answers.
- **Labs / Push / Stories:** reviewed source/runtime preparation remains intact. Remaining provider/native/device/deployment evidence stays externally gated.
- **Admin v4:** backend #295 is merged. The private read-only admin surface includes privacy-safe Social and Delivery & Sync operational views.
- **Admin v5-v12:** #305 consolidates Product Analytics, Operations Center, count-only account support, server-side user activity filters, Catalog & Cache operations, Social media governance, Security & Access, and expanded Delivery/Notifications/Sync telemetry.
- **Admin logout hardening:** #312 is integrated into #305. Same-origin BFF logout is fail-closed on request failure, duplicate requests are suppressed, retry/error state is accessible, mobile sign-out remains reachable when the sidebar is hidden, and the mobile control has a 44×44 px touch target.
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
- fail-closed admin logout UX with accessible retry and mobile reachability;
- removal of oversized `setup-node` npm-cache restoration from the three permanent Hermes workflows after repeated ~899 MB restore stalls. Validation commands and required gates were not removed or weakened.

Historical formatting and TypeScript blockers were repaired before the current acceptance head. The canonical Prettier repair originated at `cb7881db00ea0e3fe0aa0dd57a757bc30f6cb6b6`; the later `exactOptionalPropertyTypes` issue was fixed by omitting absent `catalogQuery` instead of passing explicit `undefined`.

### Authoritative source acceptance at `513df1d5d1b2a21597cc15257a3080811cf25c16`

- Backend CI #2291 — **success**: workflow policy, backend dependency audits, lint, Prettier, backend TypeScript build, admin dependency audits, admin typecheck/build, production config, staging topology and the full test suite all passed.
- Backend PostgreSQL CI #710 — **success**: migrations, idempotency, migrated schema, auth sessions, push logout/revocation/delivery, Social API and sync correctness all passed.
- Account Deletion Receipt CI #624 — **success**.
- PR mergeability — **mergeable** against current `main`.
- unresolved review threads — **none**.
- PR state — **ready-for-review**, not merged.

### Vercel evidence

GitHub currently reports `build-rate-limit` for the merge commit `513df1d5d1b2a21597cc15257a3080811cf25c16`. This is an account/platform quota signal, not a source build failure.

The immediately preceding #312 source head `86a501911542d1d56ad24dd48b3f2ab8d1f6d31f` has a successful Vercel preview (`EQFtdVa1CedYPwmAzaXx4S4hjGud`). GitHub comparison from `86a50191…` to `513df1d5…` reports **zero changed files**; the latter is only the integration merge commit. Therefore the current admin/runtime source tree has successful Vercel build evidence even though the exact merge-commit status is quota-blocked.

Historical rate-limit, formatter and pre-fix TypeScript failures are not current source defects.

## Admin authority boundaries

- console stays read-only;
- browser never receives backend credentials or stores access/refresh tokens in JavaScript-accessible storage;
- every `/v1/admin/*` backend route stays behind the shared fail-closed admin gate;
- admin activation requires the explicit feature flag plus exact configured admin-email allowlist;
- user/session/reset mutation, notification mutation, export mutation, push retry/token mutation, sync conflict resolution, moderation actions, legal-hold changes, catalog edits, feature flags, canonical editorial publication and subscription changes remain outside this package;
- no database-backed RBAC or new admin write authority is introduced opportunistically.

## Next backend execution order

1. Keep #305 source-ready and unmerged until separate explicit production authorization is given.
2. Treat #2291/#710/#624 on source-bearing head `513df1d5…` plus the tree-identical successful Vercel preview at `86a50191…` as the current acceptance evidence; do not churn source merely to generate another preview while the platform rate limit is active.
3. If production authorization is later given, re-check the then-current PR head/base, required checks, review blockers and deployment boundary immediately before merge.
4. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears; do not invent P18-I.
5. Continue independent Phase 14 provider/native/device evidence when external prerequisites are available.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- schema inventory: [`docs/data-model.md`](data-model.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
