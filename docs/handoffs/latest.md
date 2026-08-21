# Latest Handoff

Updated: 2026-08-21

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current #305 base / backend `main`: `d705457ae36147bb65f110266da2dbceb880cc98`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- consolidated admin PR #305 is **source-ready / ready-for-review**;
- current source-bearing acceptance head: `513df1d5d1b2a21597cc15257a3080811cf25c16`;
- later documentation-only closure commits do not change the validated source tree;
- Phase 18 A-H reviewed scope remains closed; there is no approved P18-I.

Phase 18 backend closure includes #285, #290, #294, #296, #306, #307, #308 and #309. The production recommendation mapping registry remains intentionally empty because no reviewed canonical `findingCode → articleId` mappings exist. This is an editorial activation gate, not missing runtime work.

## Admin v5-v12 closure

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch: `codex/admin-v5-v12-integration-2026-08-20`.

The package adds Product Analytics, Operations Center, count-only account support, server-side User Directory activity filters, Catalog & Cache telemetry, Social media-governance telemetry, Security & Access telemetry and expanded Delivery/Notifications/Sync diagnostics.

#312 is integrated into the #305 branch and hardens operator sign-out without expanding backend authority: BFF/network logout failure does not produce a false login redirect, duplicate requests are suppressed, retry/error state is accessible, sign-out remains reachable in the mobile header, and the mobile touch target is 44×44 px.

The console remains read-only and preserves the browser → Next.js BFF → backend boundary. Operational DTOs exclude private workout/nutrition/Coach/Labs/Social content, notification contents, push tokens, reset/refresh hashes, media object keys, provider payloads and other sensitive per-user evidence.

Security/dependency/CI hardening includes deterministic lockfile-based installs, production/full dependency audits, bounded BFF refresh behavior, canonical Prettier enforcement, fail-closed logout behavior and removal of the oversized `setup-node` npm-cache restoration that repeatedly stalled the self-hosted Hermes runner. Required validation commands were not weakened.

## Final source validation checkpoint

Authoritative source-bearing acceptance at `513df1d5d1b2a21597cc15257a3080811cf25c16`:

- Backend CI #2291 — **success**, including lint, Prettier, backend build, admin typecheck/build, configuration checks and full tests;
- Backend PostgreSQL CI #710 — **success**, including migrations, idempotency, schema, auth/session, push delivery/revocation, Social API and sync correctness coverage;
- Account Deletion Receipt CI #624 — **success**;
- PR mergeability — **true**;
- unresolved review threads — **none**;
- PR state — **ready-for-review**, not merged.

GitHub currently reports the #305 merge commit as Vercel `build-rate-limit`. This is a quota/platform signal, not a source failure. The preceding #312 head `86a501911542d1d56ad24dd48b3f2ab8d1f6d31f` has successful Vercel preview `EQFtdVa1CedYPwmAzaXx4S4hjGud`, and comparison from `86a50191…` to `513df1d5…` contains **zero changed files**. The validated admin/runtime source tree therefore has successful Vercel build evidence despite the exact merge-commit quota signal.

Historical formatter, TypeScript and earlier Vercel rate-limit failures are not current source defects.

## Production boundary

Do **not** merge #305 without separate explicit production authorization. Landing the branch on backend `main` triggers the configured Peptonio Admin Vercel production deployment. Source validation, preview evidence and ready-for-review state do not authorize that activation.

Also do not perform without separate authorization:

- manual backend deployment;
- manual Vercel production deploy/activation;
- production migration execution;
- credential or allowlist changes;
- provider activation.

## Permanent boundaries

- backend owns canonical durable learning evidence and quiz correctness;
- hidden quiz answer keys remain backend-only;
- exact article-version identity is preserved through paths and recommendations;
- Knowledge remains educational and non-gamified;
- reading/quiz completion never mutates workouts, nutrition, goals, Labs, recovery or safety;
- free-form/model prose is never Coach → Learn selection authority;
- do not fabricate recommendation mappings or P18-I;
- admin remains read-only until separately reviewed write authority exists.

## Immediate continuation

1. Leave #305 source-ready and unmerged pending explicit production authorization.
2. Preserve #2291/#710/#624 on source-bearing head `513df1d5…` plus the tree-identical successful Vercel preview at `86a50191…` as the current acceptance set; do not churn source solely to bypass a platform build-rate-limit.
3. If authorization is later given, first re-check current head/base, required checks, review blockers and production state immediately before merge.
4. Continue independent bounded admin hardening only for reproduced defects without broadening write authority.
5. Continue Phase 14 provider/native/device evidence when its external prerequisites are available.
6. Do not reopen closed Phase 18 slices without a demonstrated defect or new reviewed requirement.

Reference surfaces:

- canonical baseline: [`../project-context.md`](../project-context.md);
- current status: [`../current-status.md`](../current-status.md);
- API inventory: [`../api-reference.md`](../api-reference.md);
- data model: [`../data-model.md`](../data-model.md);
- Knowledge architecture index: [`../architecture/README.md`](../architecture/README.md).
