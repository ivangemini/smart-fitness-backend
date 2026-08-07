# Account transfer checkpoint — 2026-08-07

Purpose: canonical recovery point before transferring repository ownership to a new GitHub account. This file is a checkpoint, not a substitute for re-reading current `main`, `AGENTS.md`, roadmap docs, open PRs, and actual code after transfer.

## Repository baseline

- Repository: `hon4olo/smart-fitness-backend`
- Default branch: `main`
- `main` immediately before this checkpoint commit: `e8d43fbbc0761ea452c5b37dd69b6572d8af40b8`
- That baseline is backend PR #177: permanently exclude received notification metadata.

## Open PR at checkpoint

- PR #178 — `Resolve Social block counterpart representation`
- Branch: `roadmap/p9d-block-counterpart-omission`
- Exact recorded head: `7ed4a97e1975412f677ac5caa6c9d2b1afa62403`
- Scope: omit outgoing block counterpart identity, keep incoming blocks permanently excluded, define deterministic read-only repeatable-read source-plan semantics, keep source implementation and complete Social projection disabled.
- Exact-head Backend CI and Account Deletion Receipt CI were observed successful on 2026-08-07 before this checkpoint was written. Re-check PR state after transfer before merge.

## Prepared P9-D branches that must not be lost

These branches were prepared as separate chained roadmap slices and had no open PR at checkpoint unless stated otherwise. Preserve them during account transfer and inspect/rebase them against the new `main` before opening PRs.

- `roadmap/p9d-incoming-follow-exclusion` — `acfc8c84d724f4a23b7076280dec6b922f0e0a5d`
  - permanently exclude incoming follow relationships from owner export.
- `roadmap/p9d-incoming-follow-request-exclusion` — `b05d8f85213873ecac20570c6ad1f70028c8a038`
  - permanently exclude incoming follow requests.
- `roadmap/p9d-follow-request-current-state-only` — `b885a3ba1d4e0f3b652003f10ed028af5fb5cb12`
  - export semantics are current pending request rows only; resolved/removed request history is not synthesized.
- `roadmap/p9d-deleted-post-history-exclusion` — `837049f35fb4a3a6305b7b4a50ad2291dfc69172`
  - soft-deleted authored workout-post history is permanently excluded from account export.
- `roadmap/p9d-activity-target-reference-omission` — `92e35496ba8192bbf9d036520b1cbfbd4c60d9b3`
  - omit target-post and target-author identity/representation for owner-authored reactions/comments.
- `roadmap/p9d-activity-readable-target-only` — `dde9edee6b4cc1e5ba9d65e3fa6d9a65f4914ace`
  - owner activity is exportable only while its target remains readable at the export snapshot; deleted/inaccessible targets fail closed; audit distinguishes policy-resolved but source-plan-blocked activity tables.

## Next roadmap direction

After reconciling/merging the slices above in dependency-safe order:

1. close `counterpart_identity_representation` for outgoing follows/follow requests, using a privacy-safe representation decision;
2. define deterministic bounds/snapshot source plans for remaining policy-resolved Social tables;
3. continue P9-D according to current `docs/implementation-plan.md` and actual repository state.

Do not assume this ordering if `main` changes during transfer; re-audit first.

## Current privacy/export constraints

- Complete Social projection implementation remains disabled.
- Source implementation is not authorized merely because a policy/source-plan contract exists.
- Received Social notification metadata is permanently excluded.
- Incoming block relationships are permanently excluded.
- Managed media remains a separate notice-only mixed-policy surface unless current code/docs say otherwise after transfer.

## Operational restrictions

Do not perform any of the following without direct user authorization:

- backend deployment or production activation;
- production migration execution;
- credential/secret rotation or production credential changes;
- OTA/EAS publish;
- native build/install;
- release-device activation.

Ordinary inspect/edit/test/commit/PR/merge work may proceed autonomously when safe and consistent with `AGENTS.md`.

## GitHub Actions / runner context

At checkpoint time the private backend had exhausted/near-exhausted GitHub-hosted Actions allowance and routine CI was also using a self-hosted Hermes runner. The repository had extremely high workflow-run volume. After transfer, optimize CI before returning to high-frequency agent development:

- add `concurrency` with `cancel-in-progress` where safe;
- avoid full expensive workflows for documentation-only or narrowly scoped changes;
- add appropriate path filters;
- avoid redundant jobs/setup when possible;
- keep mandatory exact-head validation for merges, but do not rerun obsolete SHAs unnecessarily.

Re-check branch protection and required status-check names after ownership transfer.

## Transfer recovery procedure

After repository ownership changes:

1. locate the repository under its new owner and verify the repository ID/history rather than assuming a fresh repository;
2. verify `main`, open PRs, all `roadmap/p9d-*` refs, tags, Actions workflows, environments, secrets/variables, deploy keys, branch protection, and self-hosted runner registration;
3. update Git remotes on Mac and Hermes;
4. reconnect/authorize GitHub integrations for the new owner/repository;
5. read `AGENTS.md`, `docs/implementation-plan.md`, relevant privacy docs, and this checkpoint;
6. compare actual `main` with the SHAs above and continue only from verified repository state.

Never reconstruct the project from memory if repository evidence disagrees with this checkpoint.