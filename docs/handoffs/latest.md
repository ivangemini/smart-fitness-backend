# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Workout export projection baseline:

- backend `main` before this slice: `0685ad1ad45106fa3647a7cf950b0c34736fa9c2`;
- mobile `main` before this slice: `5669c445000c4e6d3782826049d16feb78975858`;
- no open mobile or backend pull requests existed before the branch was created;
- the mobile implementation plan recorded four ownership-safe projections;
- this slice adds the fifth registered source projection: `workouts_programs_and_exercises`.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read:
   - `AGENTS.md`;
   - `docs/project-context.md`;
   - `docs/current-status.md`;
   - `README.md`;
   - mobile `docs/implementation-plan.md`;
   - relevant focused architecture/privacy/operations documents.
4. Confirm the task is inside the approved package.
5. Work from a clean branch based on exact current `main`.

## Completed source boundary in this slice

The `workouts_programs_and_exercises` projection:

- verifies an active authenticated owner;
- reads workout templates, sessions, normalized exercises, sets, training programs, and custom exercises in one read-only repeatable-read transaction;
- excludes tombstones and other users;
- strictly parses versioned JSON-backed records;
- rebuilds sessions from validated normalized relationships;
- excludes internal IDs, revisions, ownership/device metadata, raw JSON, source-set IDs, Coach run/session IDs, rationale codes, and arbitrary metadata;
- uses deterministic ordering and fail-closed source bounds;
- remains separate from preparation, route activation, assembly, archive generation, delivery, and mobile UI.

## Current continuation boundary

After this backend slice merges:

1. Synchronize mobile `docs/implementation-plan.md`, `docs/current-status.md`, and `docs/handoffs/latest.md` from four to five implemented projections.
2. Re-check both repositories and open pull requests.
3. The next bounded candidate surface is `coach_reviews_proposals_and_run_history`, subject to a fresh schema/privacy audit before implementation.
4. Do not start Social projection work until other-user fields, authored-versus-received activity, block relationships, notifications, and mixed-policy records are explicitly separated.

Future P9-D projections must remain owner-scoped, allowlisted, selected-column or strictly parsed, deterministically ordered, bounded, and covered by cross-user, deletion, overflow, secret-exclusion, and snapshot-consistency tests.

P9-B3 still requires exact provider/environment evidence and cannot be completed through assumptions. P9-C keeps every collection path fail closed.

## Prohibited implicit actions

Do not perform or claim:

- backend deployment;
- production migration execution;
- route or provider activation;
- worker scheduling;
- archive generation or secure delivery;
- destructive production cleanup;
- credential or DNS changes;
- production activation;
- OTA/EAS publication or native release actions.

These require direct authorization.

## Handoff update template

When replacing this checkpoint, record:

- verification date;
- exact backend and mobile `main` SHAs before the handoff update;
- open pull requests and overlap constraints;
- completed package or PR;
- validation actually run;
- active blockers;
- exact next safe action;
- actions not performed.
