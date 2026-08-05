# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Social managed-media disposition continuation baseline:

- backend `main` before this slice: `be3548f0266f819324170e24bc4d5d66bdf10189`;
- mobile `main`: `1960315fb9befe1a9ad8d34c1cce8b16983eb5d7`;
- backend PR #170 added the executable Social ownership audit and globally blocked the complete Social projection;
- backend PR #171 added only the bounded `social_profile_and_authored_posts` source;
- mobile PR #450 synchronized the canonical roadmap while preserving six complete projections;
- no open mobile or backend pull requests existed before this branch.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read `AGENTS.md`, project context/status, the mobile implementation plan, and relevant privacy/architecture documents.
4. Treat the executable Social audit and managed-media disposition as authoritative over older wording.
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

Decision `managed_media_notice_only` covers:

- `social_profiles.avatar_url`;
- `social_profiles.avatar_media_asset_id`;
- `social_workout_posts.media_asset_id`.

The executable disposition requires:

- exclusion from the owned-content and raw Social relationship/activity sources;
- assignment to the separate `managed_media_metadata` surface;
- `notice_only` disposition and `mixed_policy_review` row scope;
- no raw URLs, asset IDs, public descriptors, private object keys, hashes, provider/model fields, moderation/OCR signals, review state, appeals, legal holds, cleanup, delivery, lease, or retention internals;
- otherwise eligible non-media content remains exportable when media is missing, deleted, rejected, failed, or unavailable;
- no internal-ID or URL fallback.

All seven managed-media governance tables remain notice-only. A reviewed notice projection and binary export are not implemented. Both the complete Social projection and managed-media notice projection remain blocked.

Evidence:

- `src/privacy/data-access-export-social-media-disposition.ts`;
- `src/privacy/data-access-export-social-audit.ts`;
- `tests/data-access-export-social-audit.test.ts`;
- `docs/privacy/data-access-export-social-media-disposition.md`;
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
7. Keep complete Social projection approval, route activation, assembly, archive generation, delivery, mobile runtime integration, deployment, and production execution separate.

Candidate next decisions:

- counterpart representation for outgoing follows/requests/blocks;
- incoming follow/request third-party disclosure;
- target representation for owner-authored comments/reactions;
- notification representation without actor/target disclosure;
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

No database query or migration is introduced by the managed-media decision. Do not carry forward an earlier green run after changing source or documentation.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, complete Social projection approval, managed-media notice/binary export implementation, route/provider activation, worker scheduling, archive generation, secure delivery, destructive cleanup, credential/DNS changes, production activation, OTA/EAS publication, or native release actions.

These require direct authorization.
