# Social owned-content data-access source

Status: P9-D bounded source planning under the Social ownership audit.

Source ID: `social_profile_and_authored_posts`.

This boundary implements only the two Social tables marked `bounded_projection_ready` by `src/privacy/data-access-export-social-audit.ts`:

- `social_profiles` for the authenticated owner's own row;
- `social_workout_posts` for active posts authored by the owner.

It is not the registered `social_relationships_and_account_activity` projection. The executable audit keeps complete Social projection implementation globally blocked.

## Included owner data

The source exposes only:

- own Social username, display name, bio, visibility, created timestamp, and updated timestamp;
- active own workout posts with a strict version-1 snapshot, caption, and creation timestamp.

Workout snapshots are rebuilt into bounded title, duration, exercise, set, RPE, and total-volume values. Raw JSON is never serialized.

## Explicit exclusions

The source excludes:

- profile avatar URL and managed-media asset IDs;
- user, profile, post, workout-session, revision, and media IDs;
- password, session, token, device, sync, ownership, and idempotency material;
- source workout-session IDs and revisions;
- deleted posts and raw tombstone state;
- unknown snapshot keys or unsupported snapshot versions;
- follows, followers, follow requests, and blocks;
- reactions, comments, received engagement, and notifications;
- counterpart, actor, target-author, or other-user fields;
- moderation, restrictions, anti-abuse state, reports, managed-media governance, provider payloads, and operational lifecycle data.

The output deliberately uses `sourceId`, not the registered Social `surfaceId`, and contains `fullSurfaceProjectionAllowed: false`.

## Managed-media disposition

Decision `managed_media_notice_only` keeps profile avatars and workout-post media outside this source.

The profile `avatar_url`, `avatar_media_asset_id`, and post `media_asset_id` bindings map only to the separate registered `managed_media_metadata` notice surface. They do not cause this source to expose a raw URL, asset ID, public descriptor, object key, content hash, provider/model field, moderation/OCR signal, reviewer state, appeal, legal hold, cleanup, delivery, lease, or retention metadata.

Missing, deleted, rejected, failed, or unavailable media does not block export of otherwise eligible non-media profile/post content. No internal identifier or raw URL is substituted.

The notice surface remains `mixed_policy_review`, and its projection implementation is still blocked. This decision does not add binary media or public notice text.

Evidence: `docs/privacy/data-access-export-social-media-disposition.md`.

## Snapshot and transaction rules

All reads occur in one read-only `REPEATABLE READ` PostgreSQL transaction after verifying that the authenticated owner exists and is not soft deleted.

The source:

- deterministically orders posts by creation timestamp and internal row ID while omitting that ID from output;
- fails closed above 1,000 active authored posts;
- requires snapshot version 1;
- uses a strict parser that rejects unknown or malformed fields;
- excludes missing and deleted owners;
- excludes deleted posts;
- returns `profile: null` when the active owner has no Social profile.

The 1,000-post cap is a source-safety bound, not product pagination or legal-response policy.

## Evidence

Implementation:

- `src/privacy/data-access-export-social-audit.ts`;
- `src/privacy/data-access-export-social-media-disposition.ts`;
- `src/repositories/data-access-export-social-snapshot-parser.ts`;
- `src/repositories/data-access-export-social-records.ts`;
- `src/repositories/data-access-export-social-repository.ts`;
- `src/privacy/data-access-export-social-projection.ts`.

Tests:

- `tests/data-access-export-social-audit.test.ts`;
- `tests/data-access-export-social-projection.test.ts`;
- `tests/data-access-export-social-repository.test.ts`;
- `tests/data-access-export-social-safety.test.ts`;
- `tests/data-access-export-projection-registry-alignment.test.ts`.

PostgreSQL evidence covers owner and cross-user isolation, deleted owners and posts, strict snapshot failure, actual post-bound overflow, internal-field exclusion, raw-avatar exclusion, and one repeatable-read snapshot across profile and post reads.

## Remaining Social blockers

The complete registered Social surface remains blocked on:

- counterpart identity representation;
- incoming third-party relationship and activity disclosure;
- outgoing block counterpart representation while permanently excluding incoming blocks;
- target representation for authored comments and reactions;
- notification actor and target representation;
- deleted, blocked, private, and inaccessible target semantics;
- deterministic bounds and snapshot semantics for every remaining table.

Managed media is no longer an unresolved Social-surface decision: it is conservatively assigned to a separate notice-only mixed-policy surface and remains excluded here.

No graph, action, received-activity, notification, or media source may be added to this output merely because own profile and own posts are bounded.

## Authorization boundary

This source remains disconnected from export preparation and optional route composition. It does not authorize route activation, registered-surface assembly, archive generation, audit persistence, secure delivery, mobile integration, deployment, or production use.
