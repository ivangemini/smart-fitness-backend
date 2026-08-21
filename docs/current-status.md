# Smart Fitness Backend Current Status

Updated: 2026-08-21

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the short current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current verified backend `main`: `a6179aff35093325f0571139d6ced7e3987a2f10` (#309);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- active source-validation workstream: Admin v5-v12 consolidation #305;
- canonical cross-repository roadmap: mobile `docs/implementation-plan.md`.

A merge to `main` is source state only. It does not prove deployment, production migration execution, configured provider behavior, physical-device behavior, editorial publication or release activation.

## Current state

- **Coach questions:** authenticated read-only `/v1/coach/questions` uses bounded purpose-specific evidence and strict structured answers.
- **Labs / Push / Stories:** reviewed source/runtime preparation remains intact. Remaining provider/native/device/deployment evidence stays externally gated.
- **Admin v4:** backend #295 is merged. The private read-only admin surface includes privacy-safe Social and Delivery & Sync operational views.
- **Admin v5-v12:** backend #305 is the active consolidated read-only admin source package. It adds Product Analytics, Operations Center, count-only account support, server-side user activity filters, Catalog & Cache operations, Social media governance, Security & Access, and expanded Delivery/Notifications/Sync telemetry.
- **Phase 17:** P17-A through P17-D remain source/CI-complete; richer P17-E remains requirement-gated.
- **Phase 18:** P18-A through P18-H are source/CI-complete and merged for the reviewed scope. Backend closure includes #285, #290, #294, #296, #306, #307, #308 and #309. There is no approved P18-I.

## Phase 18 merged authority

The backend now contains:

- canonical Knowledge persistence, immutable localized article versions, reviewed evidence/source linkage and fail-closed publication eligibility;
- provider-neutral editorial preparation where model output alone cannot publish;
- exact-version reviewed quiz authority with hidden answer keys remaining backend-only;
- private account-owned `unseen | read | understood | refresh_useful` learning evidence with deletion/export/privacy coverage;
- deterministic Coach → Learn selection over strict normalized findings and versioned mapping rules;
- deterministic trusted finding provenance from persisted Combined Coach runs;
- reviewed immutable learning paths;
- optional Coach run-detail Learn projection that cannot make an otherwise valid Coach run fail.

The reviewed Coach → Learn mapping registry is intentionally empty because no approved canonical `findingCode → articleId` mappings currently exist. Do not invent article IDs, placeholder UUIDs or provider-selected fallback lessons. This is a content/editorial activation gate, not unfinished P18 runtime infrastructure.

## Active Admin v5-v12 package

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch: `codex/admin-v5-v12-integration-2026-08-20`.

The package preserves the browser → Next.js BFF → backend boundary and remains read-only. It adds aggregate or count-bounded operational surfaces while excluding private domain payloads, token/reset hashes, push tokens, provider payloads, authored Social content, Labs document contents and other sensitive per-user evidence.

Dependency/security hardening includes:

- committed root and `admin-console/` npm lockfiles;
- deterministic `npm ci` validation for both graphs;
- permanent production-only and full dependency audit gates;
- patched dependency resolution for the audited dependency issues without opportunistic major framework migration;
- bounded BFF refresh-token rotation after normal short-lived access-cookie expiry, while invalid/forbidden authority clears the session and transient upstream failures do not unnecessarily destroy valid cookies.

Required source acceptance for the current exact head remains:

1. Backend CI;
2. Backend PostgreSQL CI;
3. Account Deletion Receipt CI;
4. admin-console Vercel preview production build;
5. mergeability against exact current `main` with no unresolved review blockers.

Validation evidence on 2026-08-21:

- pre-format head `0d311b59a5c4f9e93513096b6d10f7367f6ac51c` passed Backend PostgreSQL CI and Account Deletion Receipt CI;
- its Backend CI passed dependency audits and lint, then stopped only at the repository Prettier gate with 15 demonstrated files;
- diagnostic PR #310 produced the exact repository-Prettier artifact for those 15 files; a one-shot same-repository formatter run is applying only that generated formatting delta before final exact-head validation;
- temporary workflow write authority is removed from the #305 branch before the final acceptance run; the permanent Backend CI remains `contents: read`.

Do not treat the pre-format green PostgreSQL/receipt evidence as final acceptance after the formatter changes the exact head. Re-run the full required source gates on the resulting head.

Do not merge #305 solely because source validation is green: landing this admin branch on `main` triggers the configured Vercel production deployment and therefore remains an explicit production-affecting action.

## Admin v5-v12 authority boundaries

- console stays read-only;
- browser never receives backend credentials or stores access/refresh tokens in JavaScript-accessible storage;
- every `/v1/admin/*` backend route stays behind the shared fail-closed admin gate;
- admin activation requires the explicit feature flag plus the exact configured admin-email allowlist;
- user/session/reset mutation, notification mutation, export grant/cleanup mutation, push retry/token mutation, sync conflict resolution, moderation actions, legal-hold changes, catalog edits, feature flags, canonical editorial publication and subscription changes remain outside this package;
- no database-backed RBAC or new admin write authority is introduced opportunistically;
- no backend deployment, production activation, production migration execution or credential change is authorized by source completion.

## Next backend execution order

1. Apply the exact repository-Prettier output for the 15 demonstrated #305 formatting failures, with no semantic edits in that formatting commit.
2. Run fresh exact-head Backend CI, Backend PostgreSQL CI and Account Deletion Receipt CI against the permanent read-only workflow.
3. Validate the exact-head admin-console Vercel preview and PR mergeability/review blockers.
4. When all required source gates are green, mark #305 source-ready/review-ready but do not merge it without explicit production authorization.
5. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears; do not invent P18-I.
6. Continue independent Phase 14 provider/native/device evidence when external prerequisites are available.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- schema inventory: [`docs/data-model.md`](data-model.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
