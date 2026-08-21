# Latest Handoff

Updated: 2026-08-21

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current #305 base / backend `main`: `d705457ae36147bb65f110266da2dbceb880cc98`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- consolidated admin PR #305 is **source-ready / ready-for-review**;
- last source-bearing validation checkpoint: `30ae283657b91bd5068303ef1d504c16a036ff62`;
- current #305 head / docs closure: `d636d948bd75db8f399227d7ea6e2b51596f2571`;
- Phase 18 A-H reviewed scope remains closed; there is no approved P18-I.

Phase 18 backend closure includes #285, #290, #294, #296, #306, #307, #308 and #309. The production recommendation mapping registry remains intentionally empty because no reviewed canonical `findingCode → articleId` mappings exist. This is an editorial activation gate, not missing runtime work.

## Admin v5-v12 closure

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch: `codex/admin-v5-v12-integration-2026-08-20`.

The package adds Product Analytics, Operations Center, count-only account support, server-side User Directory activity filters, Catalog & Cache telemetry, Social media-governance telemetry, Security & Access telemetry and expanded Delivery/Notifications/Sync diagnostics.

The console remains read-only and preserves the browser → Next.js BFF → backend boundary. Operational DTOs exclude private workout/nutrition/Coach/Labs/Social content, notification contents, push tokens, reset/refresh hashes, media object keys, provider payloads and other sensitive per-user evidence.

Security/dependency/CI hardening includes deterministic lockfile-based installs, production/full dependency audits, bounded BFF refresh behavior, canonical Prettier enforcement and removal of the oversized `setup-node` npm-cache restoration that repeatedly stalled the self-hosted Hermes runner. Required validation commands were not weakened.

## Final validation checkpoint

Authoritative exact-head validation at `d636d948bd75db8f399227d7ea6e2b51596f2571`:

- Backend CI #2278 — **success**;
- Backend PostgreSQL CI #709 — **success**, including migrations, auth/session, push, Social API and sync correctness coverage;
- Account Deletion Receipt CI #623 — **success**;
- exact-head Vercel preview — **success**;
- PR mergeability — **true**;
- unresolved review threads — **none**;
- PR state — **ready-for-review**, not merged.

The preceding source-bearing head `30ae283657b91bd5068303ef1d504c16a036ff62` also passed the complete source suite. The current head adds the source-ready documentation closure and independently passed the same required exact-head gates.

The earlier Vercel build-rate-limit signal and historical formatter/type failures are obsolete evidence, not current blockers.

## Production boundary

Do **not** merge #305 without separate explicit production authorization. Landing the branch on backend `main` triggers the configured Peptonio Admin Vercel production deployment. Source validation, green preview evidence and ready-for-review state do not authorize that activation.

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
2. Preserve #2278/#709/#623 plus exact-head Vercel success as the final #305 acceptance set; do not churn the branch merely to regenerate green evidence.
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
