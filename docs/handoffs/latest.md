# Latest Handoff

Updated: 2026-08-21

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current #305 base / backend `main`: `d705457ae36147bb65f110266da2dbceb880cc98`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- consolidated admin PR #305 is **source-ready / ready-for-review**;
- validated source head: `30ae283657b91bd5068303ef1d504c16a036ff62`;
- Phase 18 A-H reviewed scope remains closed; there is no approved P18-I.

Phase 18 backend closure includes #285, #290, #294, #296, #306, #307, #308 and #309. The production recommendation mapping registry remains intentionally empty because no reviewed canonical `findingCode → articleId` mappings exist. This is an editorial activation gate, not missing runtime work.

## Admin v5-v12 closure

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch: `codex/admin-v5-v12-integration-2026-08-20`.

The package adds Product Analytics, Operations Center, count-only account support, server-side User Directory activity filters, Catalog & Cache telemetry, Social media-governance telemetry, Security & Access telemetry and expanded Delivery/Notifications/Sync diagnostics.

The console remains read-only and preserves the browser → Next.js BFF → backend boundary. Operational DTOs exclude private workout/nutrition/Coach/Labs/Social content, notification contents, push tokens, reset/refresh hashes, media object keys, provider payloads and other sensitive per-user evidence.

Security/dependency/CI hardening includes deterministic lockfile-based installs, production/full dependency audits, bounded BFF refresh behavior, canonical Prettier enforcement and removal of the oversized `setup-node` npm-cache restoration that repeatedly stalled the self-hosted Hermes runner. Required validation commands were not weakened.

## Validation checkpoint

Authoritative source validation at `30ae283657b91bd5068303ef1d504c16a036ff62`:

- Backend CI #2277 — **success**;
- Backend PostgreSQL CI #708 — **success**, including the full social API and sync correctness integration suites;
- Account Deletion Receipt CI #622 — **success**;
- PR mergeability — **true**;
- unresolved review threads — **none**;
- PR state — **ready-for-review**, not merged.

The exact-head Vercel Git status is blocked by the account/platform build-rate-limit rather than a build error. READY deployment `dpl_DVYURhAaZePMjpzW1BPW4mLxyoay` at `cb7881db00ea0e3fe0aa0dd57a757bc30f6cb6b6` validates the same `admin-console/` tree: the commit comparison from that READY commit to validated source head `30ae283657b91bd5068303ef1d504c16a036ff62` contains no `admin-console/` changes.

Historical failures from obsolete synthetic merges and pre-format heads are not current defects.

## Production boundary

Do **not** merge #305 without separate explicit production authorization. Landing the branch on backend `main` triggers the configured Peptonio Admin Vercel production deployment. Source validation, READY preview evidence and ready-for-review state do not authorize that activation.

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
2. If authorization is later given, first re-check current head/base, required checks, review blockers and Vercel/production state immediately before merge.
3. Do not churn #305 merely to retry preview builds while the Vercel build-rate-limit is active; the current admin frontend tree already has READY evidence.
4. Continue independent Phase 14 provider/native/device evidence when its external prerequisites are available.
5. Do not reopen closed Phase 18 slices without a demonstrated defect or new reviewed requirement.

Reference surfaces:

- canonical baseline: [`../project-context.md`](../project-context.md);
- current status: [`../current-status.md`](../current-status.md);
- API inventory: [`../api-reference.md`](../api-reference.md);
- data model: [`../data-model.md`](../data-model.md);
- Knowledge architecture index: [`../architecture/README.md`](../architecture/README.md).
