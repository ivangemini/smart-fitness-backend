# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Documentation refresh baseline:

- backend `main` at the final refresh check: `947989f8adfe85fa34248fc439b07e210f00d1b4`;
- mobile `main` before the refresh: `edc457a6de504434ca555f3305535ae0ef01bab8`;
- backend PR #165 merged the `nutrition_and_meal_data` export projection;
- no overlapping backend feature PR remained at the final refresh check.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open PRs and avoid overlapping active branches.
3. Read:
   - `AGENTS.md`;
   - `docs/project-context.md`;
   - `docs/current-status.md`;
   - `README.md`;
   - mobile `docs/implementation-plan.md`;
   - relevant focused architecture/privacy/operations documents.
4. Confirm the task is inside the approved package.
5. Work from a clean branch based on exact current `main`.

## Current continuation boundary

- Backend `main` contains four ownership-safe source projections, including `nutrition_and_meal_data`.
- Before another P9-D slice, synchronize the mobile implementation plan if it still describes only three projections.
- Future P9-D projections must be owner-scoped, allowlisted, selected-column or strictly parsed, deterministically ordered, bounded, and covered by cross-user, deletion, overflow, secret-exclusion, and snapshot-consistency tests.
- A projection must remain separate from route activation, multi-surface assembly, archive generation, secure delivery, and mobile UI unless those scopes are separately approved.
- P9-B3 requires exact provider/environment evidence and cannot be completed through assumptions.
- P9-C keeps every collection path fail closed.

## Prohibited implicit actions

Do not perform or claim:

- backend deployment;
- production migration execution;
- provider or staging activation;
- worker scheduling;
- destructive production cleanup;
- credential or DNS changes;
- production activation;
- OTA/EAS publication or native release actions in the mobile repository.

These require direct authorization.

## Handoff update template

When replacing this checkpoint, record:

- verification date;
- exact backend and mobile `main` SHAs before the handoff update;
- open PRs and overlap constraints;
- completed package or PR;
- validation actually run;
- active blockers;
- exact next safe action;
- actions not performed.
