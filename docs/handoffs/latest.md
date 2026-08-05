# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Social data-access export ownership-audit baseline:

- backend `main` before this slice: `d5b2f887de43988dba16144859c276acf20351b4`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- backend PR #168 merged the sixth registered projection, `coach_reviews_proposals_and_run_history`;
- backend PR #169 hardened Coach parent-run/child-stage lifecycle integrity;
- mobile PR #448 synchronized the canonical roadmap and selected a Social schema/privacy audit as the next safe slice;
- no open mobile or backend pull requests existed before this branch was created.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read `AGENTS.md`, current status, mobile implementation plan, and relevant privacy/architecture documents.
4. Confirm the task is inside the approved package.
5. Work from a clean branch based on exact current `main`.

## Completed audit boundary

The Social audit:

- inventories all eight registered candidate tables exactly once;
- separates own rows, owner-authored actions, owner-received records and two-sided relationship edges;
- permits bounded source planning only for the authenticated user's own profile and own active posts;
- keeps follows, follow requests, blocks, reactions, comments and notifications blocked on counterpart or third-party policy decisions;
- permanently excludes incoming block relationships from user export;
- excludes internal IDs, account ownership IDs, target IDs, idempotency/dedupe keys, source workout IDs/revisions, managed-media IDs and other-user private fields;
- keeps moderation, anti-abuse and managed-media governance in their existing notice-only or mixed-policy surfaces;
- records unresolved counterpart, received-activity, media, inaccessible-target and snapshot/bound semantics;
- sets `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED` to `false`;
- adds focused tests requiring exact candidate-table coverage and incoming-block exclusion.

Evidence: `docs/privacy/data-access-export-social-audit.md`.

No Social repository, projection DTO, query, route, assembly adapter, archive, delivery path or mobile UI is added by this slice.

## Current continuation boundary

After this audit merges:

1. Synchronize the mobile implementation plan/status/handoff with the Social audit outcome; do not count a seventh projection.
2. Decide whether a future Social projection should be split into explicit groups for own profile, authored posts, outgoing relationships/actions and received activity.
3. Resolve counterpart identity representation without internal account IDs or private fields.
4. Resolve whether and how incoming follows/requests and received notifications may include third-party information.
5. Keep incoming blocks permanently excluded.
6. Resolve managed avatar/post media as export data versus notice-only metadata.
7. Define deleted, blocked, private and inaccessible target behavior plus deterministic source bounds and one repeatable-read snapshot.
8. Only after those decisions may a bounded Social repository/projection slice be proposed.

Multi-surface assembly, route activation, audit/idempotency, archive generation, secure delivery and mobile integration remain separate future scopes and are not authorized by this audit.

P9-B3 still requires exact provider/environment evidence and cannot be completed through assumptions. P9-C keeps every collection path fail closed.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route/provider activation, worker scheduling, archive generation, secure delivery, destructive cleanup, credential/DNS changes, production activation, OTA/EAS publication, or native release actions.

These require direct authorization.
