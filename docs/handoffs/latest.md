# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Social notification-representation continuation baseline:

- backend `main` before this slice: `9a19bff2bf8ce327b7cbeda77fc3097c5994b40e`;
- mobile `main`: `4cf8494c8a960874747ff8b3cc32109f3c91aadc`;
- backend PR #170 added the executable Social ownership audit and globally blocked the complete Social projection;
- backend PR #171 added only the bounded `social_profile_and_authored_posts` source;
- backend PR #172 resolved managed-media disposition as separate notice-only mixed-policy data;
- mobile PR #451 synchronized the canonical roadmap while preserving six complete projections;
- no open mobile or backend pull requests existed before this branch.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read `AGENTS.md`, project context/status, the mobile implementation plan, and relevant privacy/architecture documents.
4. Treat the executable Social audit, managed-media disposition, and notification representation as authoritative over older wording.
5. Confirm the task is inside one approved source boundary.
6. Work from a clean branch based on exact current `main`.

## Completed owned-content source boundary

`social_profile_and_authored_posts`:

- verifies an active authenticated owner;
- reads only the owner's Social profile and active authored workout posts;
- uses one read-only repeatable-read transaction;
- strictly parses version-1 post snapshots and rejects unknown fields;
- exposes username, display name, bio, visibility, profile timestamps, strict post snapshot, caption, and post creation timestamp;
- excludes raw avatar URL, managed-media IDs, internal IDs, source revisions, idempotency keys, raw JSON, tombstones, and all other-user data;
- excludes graph edges, follow requests, blocks, reactions, comments, received engagement, and notifications;
- fails closed above 1,000 active authored posts;
- uses a non-surface source ID and sets `fullSurfaceProjectionAllowed: false`;
- remains outside the implemented projection registry.

The total complete projection count remains six.

## Resolved managed-media decision

Decision `managed_media_notice_only`:

- excludes avatar/post-media references from Social owned-content and raw relationship/activity sources;
- maps them to `managed_media_metadata` as `notice_only` / `mixed_policy_review`;
- excludes raw URLs, asset IDs, descriptors, private object keys, hashes, provider/model fields, moderation/OCR signals, review state, appeals, legal holds, cleanup, delivery, lease, and retention internals;
- preserves otherwise eligible non-media content when media is missing or unavailable;
- prohibits internal-ID and URL fallback;
- keeps the separate notice projection and binary export blocked.

## Resolved notification representation

Decision `notification_metadata_without_actor_or_target` defines a maximum future shape of:

- closed notification type;
- read timestamp;
- creation timestamp.

The executable contract requires:

- `owner_is_subject_only` row scope;
- exact agreement with `SOCIAL_NOTIFICATION_TYPES`;
- actor and target representation set to `omit`;
- actor and target lifecycle semantics set to `no_export_effect`;
- exclusion of actor/recipient IDs, actor profile/display fields, post/comment IDs and content, dedupe keys, and delivery metadata;
- `receivedActivityDisclosure: blocked`;
- `sourceImplementationAllowed: false`.

The decision removes actor/target representation and actor/target lifecycle questions from the notification boundary. It does not decide whether received notifications are disclosed, and it does not define notification bounds, ordering, repeatable-read semantics, or PostgreSQL source evidence.

Evidence:

- `src/privacy/data-access-export-social-notification-disposition.ts`;
- `src/privacy/data-access-export-social-audit.ts`;
- `tests/data-access-export-social-audit.test.ts`;
- `docs/privacy/data-access-export-social-notification-disposition.md`;
- `docs/privacy/data-access-export-social-audit.md`;
- `docs/privacy/data-access-export-social-projection.md`.

## Current continuation boundary

After this decision merges:

1. Synchronize mobile implementation-plan/status/handoff documents without changing the six-projection count.
2. Re-check both repositories and open pull requests.
3. Select exactly one remaining Social audit decision.
4. Define its conservative representation, exclusion list, deleted/private/blocked semantics where applicable, deterministic bounds, and required evidence before implementation.
5. Keep incoming block disclosure permanently prohibited.
6. Keep received third-party activity out of owner-authored exports unless separately approved.
7. Keep complete Social projection approval, notification source implementation, managed-media notice/binary implementation, route activation, assembly, archive generation, delivery, mobile runtime integration, deployment, and production execution separate.

Candidate next decisions:

- counterpart representation for outgoing follows/requests/blocks;
- incoming follow/request third-party disclosure;
- whether minimized actor/target-free notification metadata is disclosed at all;
- target representation for owner-authored comments/reactions;
- deleted, blocked, private, and inaccessible target behavior;
- deterministic bounds and snapshot semantics for one exact remaining table boundary.

P9-B3 still requires exact provider/environment evidence. P9-C keeps all collection paths fail closed.

## Validation evidence required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- migration application and idempotency;
- PostgreSQL schema, Social API, Sync, and production-health startup;
- separate account-deletion receipt workflow.

No database query or migration is introduced by the notification-representation decision. Do not carry forward an earlier green run after changing source or documentation.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, complete Social projection approval, notification source implementation/disclosure, managed-media notice/binary export implementation, route/provider activation, worker scheduling, archive generation, secure delivery, destructive cleanup, credential/DNS changes, production activation, OTA/EAS publication, or native release actions.

These require direct authorization.
