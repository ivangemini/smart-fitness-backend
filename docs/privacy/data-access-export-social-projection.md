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

## Notification representation

Decision `notification_metadata_without_actor_or_target` does not add notifications to this source.

It defines only the maximum future notification shape:

- closed notification type;
- read timestamp;
- creation timestamp.

Actor and target representation are always omitted. No actor ID/profile data, post/comment ID, target content, dedupe key, or delivery metadata may be exposed. Actor or target deletion, blocking, privacy changes, or inaccessibility have no representation effect because those entities are absent.

Received-notification disclosure and notification source implementation remain blocked.

The separate source plan now defines active-owner/recipient selection, one read-only repeatable-read transaction, deterministic `created_at`/internal-ID ordering, internal tie-breaker exclusion, a 5,000-row fail-closed maximum, no silent truncation, closed type/target validation, and self-actor rejection. Deleted-owner, cross-user isolation, real overflow, and snapshot consistency remain future PostgreSQL evidence rather than implemented behavior.

Evidence:

- `docs/privacy/data-access-export-social-notification-disposition.md`;
- `docs/privacy/data-access-export-social-notification-source-plan.md`.

## Snapshot and transaction rules

All owned-content reads occur in one read-only `REPEATABLE READ` PostgreSQL transaction after verifying that the authenticated owner exists and is not soft deleted.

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

Implementation and decisions:

- `src/privacy/data-access-export-social-audit.ts`;
- `src/privacy/data-access-export-social-media-disposition.ts`;
- `src/privacy/data-access-export-social-notification-disposition.ts`;
- `src/privacy/data-access-export-social-notification-source-plan.ts`;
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
- incoming third-party relationship and activity disclosure, including whether minimized notification metadata is included at all;
- outgoing block counterpart representation while permanently excluding incoming blocks;
- target representation for authored comments and reactions;
- deleted, blocked, private, and inaccessible target semantics where target data exists;
- deterministic bounds and snapshot semantics for the remaining graph/action tables.

Managed media is conservatively assigned to a separate notice-only mixed-policy surface. Notification actor/target representation and notification-specific source-plan semantics are resolved. These decisions do not authorize notification disclosure or a new source.

No graph, action, received-activity, notification, or media source may be added to this output merely because own profile and own posts are bounded.

## Authorization boundary

This source remains disconnected from export preparation and optional route composition. It does not authorize route activation, registered-surface assembly, notification disclosure, managed-media notice/binary implementation, archive generation, audit persistence, secure delivery, mobile integration, deployment, or production use.
