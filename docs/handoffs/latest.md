# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Social ownership-audit continuation baseline:

- backend `main`: `f840253791414abca044e85d4a50e78789699a14`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- backend PR #169 hardened Coach lifecycle integrity;
- backend PR #170 added the executable Social ownership audit and globally blocked full Social projection implementation;
- mobile PR #448 records six complete ownership-safe projections;
- backend PR #171 is narrowed to the audit-approved own-profile and own-post source only;
- no mobile pull requests were open at this checkpoint.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read `AGENTS.md`, project context/status, the mobile implementation plan, and relevant privacy/architecture documents.
4. Treat the executable Social audit as authoritative over older handoff wording.
5. Confirm the task is inside one approved source boundary.
6. Work from a clean branch based on exact current `main`.

## Completed source boundary

PR #171 adds the bounded source `social_profile_and_authored_posts`.

It:

- verifies an active authenticated owner;
- reads only the owner's Social profile and active authored workout posts;
- uses one read-only repeatable-read transaction;
- strictly parses version-1 post snapshots and rejects unknown fields;
- exposes username, display name, bio, visibility, profile timestamps, strict post snapshot, caption, and post creation timestamp;
- excludes raw avatar URL, managed-media IDs, internal row/account/session IDs, source revisions, idempotency keys, raw JSON, tombstones, and all other-user data;
- excludes graph edges, follow requests, blocks, reactions, comments, received engagement, and notifications;
- fails closed above 1,000 active authored posts;
- uses a non-surface source ID and sets `fullSurfaceProjectionAllowed: false`;
- remains outside the implemented projection registry.

The registered Social surface is still blocked. The total complete projection count remains six.

## Current continuation boundary

After PR #171 merges:

1. Synchronize mobile implementation-plan/status/handoff documents to record the bounded owned-content source without changing the six-projection count.
2. Re-check both repositories and open pull requests.
3. Select exactly one unresolved audit decision for the next backend source slice.
4. Define the conservative representation, exclusion list, deleted/private/blocked semantics, deterministic bounds, and PostgreSQL evidence before implementation.
5. Keep incoming block disclosure permanently prohibited.
6. Keep received third-party activity out of owner-authored exports unless separately approved.
7. Keep route activation, assembly, archive generation, delivery, mobile runtime integration, deployment, and production execution as separate authorization-gated scopes.

P9-B3 still requires exact provider/environment evidence. P9-C keeps all collection paths fail closed.

## Validation evidence required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- migration application and idempotency;
- PostgreSQL schema, Social API, Sync, Social owned-content source, and production-health startup;
- separate account-deletion receipt workflow.

Do not carry forward an earlier green run after changing source or documentation. Re-run required checks on the exact final PR head.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, full Social projection approval, route/provider activation, worker scheduling, archive generation, secure delivery, destructive cleanup, credential/DNS changes, production activation, OTA/EAS publication, or native release actions.

These require direct authorization.
