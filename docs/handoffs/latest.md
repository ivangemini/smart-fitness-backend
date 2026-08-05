# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Social data-access projection baseline:

- backend `main` before this slice: `d5b2f887de43988dba16144859c276acf20351b4`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- backend PR #169 hardened Coach parent-run and child-stage lifecycle integrity;
- mobile PRs #447 and #448 synchronized the canonical roadmap to six ownership-safe projections;
- backend PR #171 adds the seventh and final registered candidate projection, `social_relationships_and_account_activity`;
- no mobile pull requests were open during the final Social review.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read `AGENTS.md`, project context/status, mobile implementation plan, and relevant privacy/architecture documents.
4. Confirm the task is inside the approved package.
5. Work from a clean branch based on exact current `main`.

## Completed source boundary

The Social projection:

- verifies an active authenticated owner;
- reads the owner's Social profile, graph, active authored posts, authored reactions/comments, received engagement aggregates, and notifications in one read-only repeatable-read transaction;
- strictly parses version-1 workout post snapshots and rejects unknown or malformed fields;
- exposes only reviewed user-facing values and deterministic timestamps;
- represents other accounts only by current Social username/display name when the account is active;
- represents missing or soft-deleted counterparties as `null`, never an internal UUID or stale handle;
- exports blocks initiated by the owner but not incoming-block identity;
- exports received comments and reactions only as counts on the owner's active posts;
- excludes IDs, revisions, idempotency/dedupe material, source-session state, managed-media metadata, received comment bodies, reaction actor lists, moderation, anti-abuse, provider, and operational records;
- uses explicit fail-closed bounds with PostgreSQL overflow evidence;
- remains separate from preparation invocation, route activation, assembly, archive generation, delivery, and mobile UI.

The registered preparation inventory now has seven separately implemented ownership-safe candidate projections. This completes source projection coverage only; it does not complete a user-facing data-access export.

## Current continuation boundary

After backend PR #171 merges:

1. Synchronize mobile `docs/implementation-plan.md`, `docs/current-status.md`, and `docs/handoffs/latest.md` from six to seven implemented projections.
2. Re-check both repositories and open pull requests.
3. Treat deterministic multi-surface assembly as the next possible backend source design, not as an implicitly authorized implementation.
4. Define cross-surface snapshot semantics, deterministic ordering, total-size bounds, audit/idempotency state, duplicate-request behavior, and committed-response-loss behavior before composing projections.
5. Keep notice-only and mixed-policy surfaces out of raw assembly unless separately reviewed.
6. Keep route activation, archive generation, secure delivery, mobile integration, deployment, and production execution as distinct authorization-gated scopes.

P9-B3 still requires exact provider/environment evidence and cannot be completed through assumptions. P9-C keeps every collection path fail closed.

## Validation evidence required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- migration application and idempotency;
- PostgreSQL schema, Social API, Sync, Social export isolation/safety, and production-health startup;
- separate account-deletion receipt workflow.

Do not carry forward an earlier green run after changing source or documentation. Re-run required checks on the exact final PR head.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route/provider activation, worker scheduling, archive generation, secure delivery, destructive cleanup, credential/DNS changes, production activation, OTA/EAS publication, or native release actions.

These require direct authorization.
