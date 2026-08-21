# Latest Handoff

Updated: 2026-08-21

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current verified backend `main`: `a6179aff35093325f0571139d6ced7e3987a2f10` (#309);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- active consolidated admin PR: #305;
- Phase 18 A-H source/CI scope is merged/closed; there is no approved P18-I.

Phase 18 backend closure includes:

- P18-A canonical persistence/published reader through #285;
- P18-B provider-neutral editorial orchestration through #290;
- P18-D exact-version quiz authority through #294;
- P18-E account-scoped learning state through #296;
- P18-F deterministic Coach → Learn selector through #306;
- P18-H reviewed learning paths through #307;
- P18-G deterministic trusted finding authority through #308;
- P18-G optional run-detail Learn host through #309.

The production recommendation mapping registry remains intentionally empty because no reviewed canonical `findingCode → articleId` mappings exist. This is a content/editorial activation gate, not missing runtime work.

## Active work — Admin v5-v12 integration

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch:

`codex/admin-v5-v12-integration-2026-08-20`

The integrated package adds:

- Product Analytics with bounded aggregate adoption/activation signals across established domains, including privacy-safe Knowledge read evidence where applicable;
- an Operations Center over existing privacy-safe operational queues;
- count-only account support detail;
- server-side User Directory activity filters applied before pagination;
- Catalog & Cache aggregate completeness/freshness telemetry;
- Social media-governance lifecycle and review/cleanup/legal-hold counts;
- Security & Access aggregate session/device/password-reset hygiene;
- expanded Delivery, Notifications & Sync aggregate telemetry.

The console remains read-only and preserves the browser → Next.js BFF → backend boundary. Operational DTOs exclude private workout/nutrition/Coach/Labs/Social content, notification contents and identifiers, push tokens, reset/refresh hashes, media object keys, provider payloads and other sensitive per-user evidence.

## Security and dependency hardening

The package carries:

- committed root and `admin-console/` npm lockfiles;
- deterministic `npm ci` validation for both graphs;
- permanent production-only and full npm audit gates for backend and admin dependency graphs;
- patched vulnerable/transitive dependency resolution without an opportunistic major framework migration;
- a bounded BFF session-refresh flow that can rotate a still-valid refresh credential when the short-lived access cookie expires normally;
- fail-closed invalid/forbidden session handling while transient upstream failures do not opportunistically destroy otherwise valid browser session state.

Permanent regression coverage must continue to prevent restoration of the old early-rejection boundary that made the BFF refresh path unreachable after normal access-cookie expiry.

## Validation checkpoint

Historical #305 failures from an older synthetic merge are not current evidence after Phase 18 advanced `main`. The branch has been explicitly re-triggered for fresh exact-head validation against current backend `main`.

Required authoritative gates are:

- Backend CI;
- Backend PostgreSQL CI;
- Account Deletion Receipt CI;
- admin-console Vercel preview production build;
- PR mergeability/review-blocker check against exact current `main`.

If a current-head gate fails, inspect the concrete failing step/log and repair only the demonstrated issue. Do not weaken the permanent Hermes CI or workflow policy to make the branch green.

## Production boundary

Do not merge #305 without explicit production authorization. The repository's Vercel integration automatically creates the admin production deployment when this backend/admin branch lands on `main`. Source validation, preview readiness or PR readiness does not authorize that activation.

Also do not perform without separate authorization:

- manual backend deployment;
- manual Vercel production deploy/activation;
- production migration execution;
- credential or allowlist changes;
- provider activation.

## Permanent Phase 18 boundaries

- backend owns canonical durable learning evidence and quiz correctness;
- hidden quiz answer keys remain backend-only;
- exact article-version identity is preserved through paths and recommendations;
- Knowledge remains educational and non-gamified;
- reading/quiz completion never mutates workouts, nutrition, goals, Labs, recovery or safety;
- free-form/model prose is never Coach → Learn selection authority;
- do not fabricate recommendation mappings or P18-I.

## Immediate continuation

1. Complete fresh exact-head Backend CI, PostgreSQL CI and Account Deletion Receipt CI for #305.
2. Validate the current admin-console Vercel preview for the same source head/tree.
3. Repair only reproduced current-head failures.
4. Re-check exact current `main`, #305 mergeability and review threads after gates finish.
5. If all source gates are green, mark #305 ready/source-ready but keep merge withheld pending explicit production authorization.
6. Continue other work only from current merged baselines; do not reopen closed Phase 18 slices without a demonstrated defect or new reviewed requirement.

Reference surfaces:

- canonical baseline: [`../project-context.md`](../project-context.md);
- current status: [`../current-status.md`](../current-status.md);
- API inventory: [`../api-reference.md`](../api-reference.md);
- data model: [`../data-model.md`](../data-model.md);
- Knowledge architecture index: [`../architecture/README.md`](../architecture/README.md).
