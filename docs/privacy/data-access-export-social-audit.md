# Social Data-Access Export Ownership Audit

Updated: 2026-08-08

## Scope

This document records the reviewed ownership and disclosure boundary for the registered candidate surface `social_relationships_and_account_activity`.

The audit governs source/projection implementation only. It does not activate a route, assemble surfaces, generate an archive, deliver files, expose a mobile UI, deploy the backend, or access production data.

## Current result

All Social policy and deterministic source-plan decisions required for the complete candidate projection are resolved.

Decision `complete_social_projection_implemented_with_postgresql_evidence` approves the reviewed complete source/projection implementation. `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED` is therefore `true`.

This approval is deliberately narrower than product availability. The optional preparation route remains fail closed, preparation does not invoke projections, and no assembly/archive/delivery path exists.

## Candidate-table decisions

### `social_profiles`

- row scope: authenticated owner's own row only;
- included: username, display name, bio, visibility, created timestamp, updated timestamp;
- excluded: internal IDs, account ownership IDs, avatar URL, managed-media asset ID.

### `social_follows`

- row scope: owner as actor/follower only;
- included: outgoing direction and creation timestamp;
- incoming follows: permanently excluded;
- counterpart identity/private fields: omitted.

### `social_follow_requests`

- row scope: owner as requester only;
- included: outgoing direction, creation timestamp, update timestamp;
- incoming requests: permanently excluded;
- resolved/removed request history: not synthesized;
- counterpart identity/private fields: omitted.

### `social_blocks`

- row scope: owner as blocker only;
- included: outgoing block creation timestamp;
- rows where owner is the blocked party: permanently excluded;
- counterpart identity/private fields: omitted.

### `social_workout_posts`

- row scope: active posts authored by the owner only;
- included: strict version-1 workout snapshot, caption, creation timestamp;
- deleted post history: not reconstructed;
- internal/source-workout/revision/idempotency/media fields: excluded.

### `social_workout_reactions`

- row scope: reactions authored by the owner only;
- included: creation timestamp;
- target representation: omitted;
- activity is included only if the target is currently readable in the export snapshot.

### `social_workout_comments`

- row scope: comments authored by the owner only;
- included: body and creation timestamp;
- target representation: omitted;
- comments authored by other users: excluded;
- activity is included only if the target is currently readable in the export snapshot.

### `social_notifications`

- disposition: permanently excluded from the complete Social projection;
- received third-party activity is not treated as owner-authored export data;
- notification type, timestamps, actor/target data, IDs, dedupe key, and delivery metadata are all excluded from this projection;
- the existing notification source plan remains a retained non-implementable specification.

## Readable-target rule for authored activity

A reaction/comment target is readable only when all required state agrees in the same snapshot:

- target post exists and is not soft deleted;
- target post is not moderation restricted;
- target-author Social profile exists and is not moderation restricted;
- no block exists in either direction between owner and target author;
- if the target profile is private and not the owner's own profile, the owner currently follows that author.

A failing predicate excludes the activity row. The projection never exports the target ID, target author, graph state, moderation state, or exclusion reason.

## Managed-media separation

Decision `managed_media_notice_only` remains unchanged.

Profile-avatar and workout-post media bindings stay outside the Social relationship/activity projection and map only to the separate `managed_media_metadata` notice-only / mixed-policy-review surface.

No raw URL, asset ID, object key, descriptor, hash, provider/model value, moderation/OCR signal, reviewer data, appeal, legal-hold, cleanup, delivery, lease, or retention internal is exposed here.

Managed-media notice projection, binary export, and public notice wording remain unimplemented.

## Snapshot, ordering, and fail-closed bounds

The complete repository verifies an active owner and reads all included Social data in one read-only PostgreSQL `REPEATABLE READ` transaction.

Bounds:

- active owner-authored posts: 1,000;
- outgoing follows: 5,000;
- current outgoing follow requests: 5,000;
- outgoing blocks: 5,000;
- eligible owner-authored reactions: 5,000;
- eligible owner-authored comments: 5,000.

Every collection uses deterministic chronological ordering plus a non-exported internal-ID tie-breaker. Overflow aborts the source rather than truncating or returning partial data.

## Executable guard

`src/privacy/data-access-export-social-audit.ts` records:

- all eight registered candidate tables exactly once;
- exact owner role per table;
- reviewed allowlists and exclusions;
- permanently excluded notifications;
- the complete set of resolved Social decisions;
- no remaining global policy/source-plan blockers;
- final complete-projection implementation approval.

Earlier isolated disposition/source-plan files intentionally retain `sourceImplementationAllowed: false` where that individual decision was not sufficient to authorize implementation by itself. They are historical non-authorization boundaries, not a replacement for the final complete-projection decision.

## Implementation and PostgreSQL evidence

Implementation:

- `src/repositories/data-access-export-social-complete-records.ts`;
- `src/repositories/data-access-export-social-complete-repository.ts`;
- `src/privacy/data-access-export-social-complete-projection.ts`.

Evidence:

- `tests/data-access-export-social-complete-projection.test.ts`;
- `tests/data-access-export-social-complete-postgres.test.ts`;
- `tests/data-access-export-social-audit.test.ts`;
- `tests/data-access-export-projection-registry-alignment.test.ts`.

The PostgreSQL test proves owner/cross-user isolation, incoming-edge exclusion, public/private/current-follow activity eligibility, block/moderation/deleted-target exclusion, missing/deleted owner handling, secret/internal-field non-disclosure, and fail-closed relationship/comment/reaction overflow.

Existing bounded owned-content evidence additionally proves strict malformed-snapshot rejection, authored-post overflow, and repeatable-read consistency for owner profile/posts.

`Backend PostgreSQL CI` explicitly runs complete Social export evidence alongside migrated-schema, Social API, and Sync PostgreSQL tests.

## Remaining boundaries outside this audit

Complete Social source implementation does not resolve or activate:

- multi-surface export assembly;
- export audit-record persistence;
- secure archive creation;
- secure delivery;
- mobile companion export/UI;
- managed-media notice/binary projection;
- public policy wording;
- optional route activation/default composition;
- deployment, production migration execution, or production data access.

Those remain separate reviewed packages.
