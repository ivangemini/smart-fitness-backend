# Social data-access export projection

Updated: 2026-08-08

Surface ID: `social_relationships_and_account_activity`.

Status: complete ownership-safe source/projection implemented after reviewed policy, source-plan, and PostgreSQL evidence. The projection remains disconnected from export preparation and route composition.

## Implemented output

The version-1 projection contains only:

- the authenticated owner's Social profile: username, display name, bio, visibility, created timestamp, and updated timestamp;
- active workout posts authored by the owner, rebuilt through the strict version-1 workout snapshot parser, plus caption and creation timestamp;
- outgoing follows as direction plus creation timestamp;
- current pending outgoing follow requests as direction plus creation and update timestamps;
- outgoing blocks as creation timestamp;
- reactions authored by the owner as creation timestamp, only when the target is currently readable;
- comments authored by the owner as body plus creation timestamp, only when the target is currently readable.

The projection does not contain counterpart identity or target identity. Internal row IDs are used only as deterministic ordering tie-breakers and are never serialized.

## Permanently or separately excluded data

The complete Social projection excludes:

- incoming follows and incoming follow requests;
- incoming block relationships;
- received notification metadata and every notification row;
- counterpart user/profile representation for follows, requests, and blocks;
- target post and target-author representation for reactions and comments;
- comments authored by other users;
- resolved or removed follow-request history;
- deleted workout-post history;
- raw avatar URLs and managed-media asset IDs;
- source workout-session IDs and revisions;
- idempotency keys, internal ownership IDs, raw database IDs, raw JSON, tombstone internals, anti-abuse state, moderation internals, provider payloads, and hidden operational metadata.

Managed media remains assigned to the separate `managed_media_metadata` surface with `notice_only` / `mixed_policy_review` disposition. Its notice projection and binary export remain unimplemented.

Received Social notifications remain permanently excluded. The retained notification source plan is non-implementable and is not queried by the complete Social repository.

## Snapshot, ordering, and bounds

The complete source verifies an active authenticated owner and performs all reads in one read-only PostgreSQL `REPEATABLE READ` transaction.

Deterministic source bounds are fail closed:

- active authored workout posts: 1,000;
- outgoing follows: 5,000;
- current outgoing follow requests: 5,000;
- outgoing blocks: 5,000;
- eligible owner-authored reactions: 5,000;
- eligible owner-authored comments: 5,000.

Rows are ordered by creation timestamp and internal row ID, with follow requests also preserving their reviewed update timestamp. Exceeding a bound aborts the complete source; there is no silent truncation, independently committed pagination, or partial projection result.

## Readable-target predicate

Owner-authored reactions and comments are included only when, in the same snapshot:

- the target workout post exists and is not soft deleted;
- the target post is not moderation restricted;
- the target author's Social profile exists and is not moderation restricted;
- there is no block in either direction between the owner and target author;
- a private target author is either the owner or currently followed by the owner.

Historical visibility is not reconstructed. If the target is deleted, private and unfollowed, blocked, moderation restricted, or otherwise inaccessible, the action is omitted without exposing why.

## Implementation evidence

Source and projection:

- `src/repositories/data-access-export-social-complete-records.ts`;
- `src/repositories/data-access-export-social-complete-repository.ts`;
- `src/privacy/data-access-export-social-complete-projection.ts`;
- `src/privacy/data-access-export-social-audit.ts`.

Policy/source-plan inputs remain in the focused Social disposition and source-plan files under `src/privacy/`.

Tests:

- `tests/data-access-export-social-complete-projection.test.ts`;
- `tests/data-access-export-social-complete-postgres.test.ts`;
- `tests/data-access-export-social-audit.test.ts`;
- `tests/data-access-export-projection-registry-alignment.test.ts`.

PostgreSQL evidence covers active/missing/deleted owners, owner/cross-user and incoming-edge isolation, public/private/current-follow visibility, block and moderation exclusions, deleted targets, internal/secret-field non-disclosure, and fail-closed relationship/comment/reaction overflow. Existing owned-content PostgreSQL evidence covers strict workout-snapshot parsing, authored-post overflow, and repeatable-read snapshot consistency for the profile/post subset.

`Backend PostgreSQL CI` explicitly executes the complete Social PostgreSQL evidence test.

## Implementation versus product availability

Decision `complete_social_projection_implemented_with_postgresql_evidence` allows the reviewed complete Social source/projection to exist and be counted as an implemented candidate projection.

This is **not** route or product activation:

- default `createApp()` still does not compose the optional data-access route;
- the optional `/v1/privacy/data-access/export/prepare` boundary remains fail closed and returns only `DATA_EXPORT_NOT_AVAILABLE` after its existing checks;
- preparation does not invoke this projection;
- multi-surface assembly, export audit persistence, archive generation, secure delivery, mobile UI, public policy wording, managed-media notice/binary export, deployment, and production execution remain separate reviewed work.
