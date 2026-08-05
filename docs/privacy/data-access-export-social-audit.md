# Social Data-Access Export Ownership Audit

Updated: 2026-08-05

## Scope

This document audits the source boundary for the registered candidate surface `social_relationships_and_account_activity`.

It does not activate a route, assemble surfaces, generate an archive, deliver files, or expose a mobile UI. The default production composition remains unchanged and the export route remains unavailable.

## Verified source baseline

Reviewed for this decision against:

- backend `main` before this slice: `f35a8c0b9a343ac759e1d617c7d088d599b0ed7a`;
- mobile `main`: `ff65bc46459922c81531f2070789c0980fc55294`;
- backend PR #171 bounded the owned-profile/owned-post source without registering a complete Social projection;
- backend PR #172 resolved managed-media disposition as separate notice-only mixed-policy data;
- backend PR #173 resolved notification actor/target representation while preserving disclosure and source blocking;
- no open mobile or backend pull requests before this branch.

Reviewed source boundaries include:

- the executable backend data inventory;
- the data-access export table-policy registry;
- Social profile, graph, workout-post, reaction, comment and notification schemas;
- the bounded `social_profile_and_authored_posts` source;
- managed-media and notification disposition contracts plus the bounded notification source plan;
- moderation, rate-limit and managed-media separation already present in the registry.

## Core finding

A table-level `authenticated_user` label is not sufficient to define row ownership for Social data.

Several Social rows join two people or represent an action by one person delivered to another. A future complete projection must distinguish:

- the authenticated user as author/actor;
- the authenticated user as recipient/subject;
- data authored by another person;
- a reviewed counterpart representation versus internal account IDs;
- safety-sensitive relationships that must not be disclosed in reverse;
- managed media from non-media Social content;
- notification metadata from actor and target identity/content.

Managed media is assigned to a separate notice-only surface. Notification actor and target representation are resolved by permanent omission, and notification-specific bounds/order/snapshot semantics are resolved through a fail-closed source plan. Remaining third-party disclosure, counterpart, action-target, inaccessible-record, and other-table deterministic-bound decisions continue to block the complete Social projection.

## Resolved managed-media decision

Decision ID: `managed_media_notice_only`.

Profile avatars and workout-post media:

- remain excluded from `social_profile_and_authored_posts`;
- remain excluded from any raw Social relationship/activity projection;
- map to the separate registered `managed_media_metadata` surface;
- retain `notice_only` disposition and `mixed_policy_review` row scope;
- do not expose raw URLs, managed asset IDs, public descriptors, object keys, hashes, provider/model fields, moderation/OCR signals, reviewer state, appeals, legal holds, cleanup, delivery, lease, or retention internals.

Missing, deleted, rejected, failed, blocked, or unavailable media references do not prevent export of the owner's otherwise eligible non-media profile/post content. No internal identifier or raw URL may be substituted.

The decision does not implement a managed-media projection, public notice, binary export, archive, delivery path, or provider lifecycle claim.

Evidence: `docs/privacy/data-access-export-social-media-disposition.md`.

## Resolved notification representation

Decision ID: `notification_metadata_without_actor_or_target`.

A future notification record may contain only:

- one of the four closed notification types;
- read timestamp;
- creation timestamp.

Actor and target representation are always omitted. Actor deletion, blocking, or profile changes have no export effect because actor data is absent. Target deletion, blocking, privacy changes, or inaccessibility likewise have no export effect because post/comment/author data is absent.

The decision does not approve disclosure of received notifications. Notification rows still reveal third-party activity, so source implementation remains blocked on received-activity disclosure.

Evidence: `docs/privacy/data-access-export-social-notification-disposition.md`.

## Resolved notification source-plan semantics

Decision ID: `notification_bounded_repeatable_read_source_plan`.

A future notification source must:

- verify an active authenticated owner;
- select only rows where the owner is the recipient;
- read owner and notifications in one read-only repeatable-read PostgreSQL transaction;
- order by `created_at` ascending and internal notification ID ascending;
- omit the internal tie-breaker from output;
- fail closed above 5,000 eligible rows;
- prohibit silent truncation, continuation tokens, or independently committed pages;
- validate the closed notification type and type-specific target shape;
- reject malformed self-actor rows.

These are technical source semantics, not approval to query or disclose notifications. Deleted-owner, cross-user isolation, real overflow, and snapshot consistency remain future PostgreSQL evidence requirements.

Evidence: `docs/privacy/data-access-export-social-notification-source-plan.md`.

## Table decisions

### `social_profiles`

Candidate row scope:

- the authenticated user's own row only.

Allowlist:

- username;
- display name;
- bio;
- visibility;
- created and updated timestamps.

Excluded:

- internal row and account IDs;
- managed-media asset IDs;
- raw avatar URL.

Bounded source implementation exists through `social_profile_and_authored_posts`. Avatar media is resolved as separate notice-only data and is not added to that source.

### `social_follows`

Candidate rows may place the authenticated user on either side of the edge:

- outgoing: the user follows another account;
- incoming: another account follows the user.

Relationship direction and timestamp are user-relevant. Counterpart representation and disclosure of incoming third-party activity remain policy decisions. Internal user IDs and private profile fields are prohibited.

### `social_follow_requests`

The same directional split is required:

- outgoing requests authored by the user;
- incoming requests authored by another person.

Counterpart representation, incoming-request disclosure, and resolved-request history semantics remain unresolved. No projection implementation is approved.

### `social_blocks`

Only rows where the authenticated user is the blocker may ever be considered.

Rows where the authenticated user is the blocked party are permanently excluded. Revealing an incoming block would expose another person's safety decision and could facilitate harassment or circumvention.

Even for outgoing blocks, counterpart representation must not use internal user IDs or private profile fields.

### `social_workout_posts`

Only active posts authored by the authenticated user are candidate source rows.

Allowlist:

- a strictly parsed workout snapshot;
- caption;
- creation timestamp.

Excluded:

- internal row/account IDs;
- source workout-session ID and revision;
- idempotency key;
- managed-media asset ID;
- raw deleted-row state.

Bounded source implementation exists through `social_profile_and_authored_posts`. Post media is resolved as separate notice-only data. Historical deleted-post inclusion remains unresolved; the current bounded source exports active posts only.

### `social_workout_reactions`

Only reactions authored by the authenticated user are candidate actions.

The internal post ID cannot be exported. A privacy-safe target representation and behavior for deleted, blocked, private or otherwise inaccessible targets remain unresolved.

Received reactions on the user's posts are actions authored by other people and are not automatically part of the user's authored activity export.

### `social_workout_comments`

Only comments authored by the authenticated user are candidate content.

Potential allowlist:

- comment body;
- creation timestamp.

Excluded:

- internal row/account/post IDs;
- idempotency key;
- target author's private fields;
- comments authored by other users on the authenticated user's posts.

A privacy-safe target representation and inaccessible-target behavior remain unresolved.

### `social_notifications`

Notifications are received by the authenticated user but describe actions authored by other people.

The representation decision allows only:

- bounded notification type;
- read timestamp;
- creation timestamp.

Always excluded:

- recipient and actor IDs;
- actor username, display name, avatar, bio, visibility, and other profile data;
- post/comment IDs and all target display/content data;
- dedupe key and internal delivery metadata.

The representation is independent of actor/target lifecycle because neither is exposed. The bounded source plan defines owner selection, ordering, repeatable-read semantics, validation, and a 5,000-row fail-closed maximum. Received-activity disclosure remains unresolved, so notification source implementation is not approved.

## Already separated surfaces

The following remain outside the raw Social relationship/activity candidate:

- `social_write_rate_limits` — notice-only anti-abuse state;
- reports, moderation actions/restrictions/runs — mixed-policy provider/operational copies;
- media assets, cleanup operations, appeals, legal holds, review actions and evidence exports — `managed_media_metadata`, notice-only and mixed-policy.

They must not be pulled into a Social projection to make it appear complete.

## Executable guard

`src/privacy/data-access-export-social-audit.ts` records:

- every current candidate table exactly once;
- row-selection direction;
- bounded allowlisted data classes;
- excluded internal, third-party, safety and managed-media classes;
- unresolved and resolved decisions;
- global `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = false`.

`src/privacy/data-access-export-social-media-disposition.ts` records:

- the two media bindings;
- owned-content exclusion behavior;
- notice-only surface and mixed-policy scope;
- unavailable-reference behavior;
- excluded media/governance data classes;
- blocked notice-projection implementation.

`src/privacy/data-access-export-social-notification-disposition.ts` records:

- exact agreement with the closed notification type set;
- the three-field metadata allowlist;
- actor/target omission and lifecycle independence;
- continued received-activity disclosure blocking;
- continued source-implementation blocking.

`src/privacy/data-access-export-social-notification-source-plan.ts` records:

- active-owner and owner-as-recipient selection;
- one read-only repeatable-read transaction;
- deterministic timestamp/internal-ID ordering;
- internal tie-breaker exclusion;
- 5,000-row fail-closed overflow behavior;
- no silent truncation or paging;
- closed type/target validation and self-actor rejection.

Focused tests preserve exact candidate-table coverage, incoming-block exclusion, managed-media registry alignment, notification actor/target omission, notification source-plan semantics, and all global implementation blockers.

## Remaining decisions before complete projection implementation

The complete projection remains blocked until the following are resolved:

1. counterpart representation without internal account IDs or private fields;
2. treatment of incoming third-party relationship/activity data, including whether minimized notification metadata is disclosed at all;
3. target representation and deleted, blocked, private, or inaccessible target semantics for owner-authored comments/reactions;
4. deterministic row bounds, ordering and repeatable-read snapshot behavior for the remaining graph/action tables;
5. exact output grouping for outgoing relationships, owner-authored actions and received activity;
6. cross-user isolation and absence of reverse block disclosure.

Strict own-post parsing, bounded own-profile/own-post snapshot semantics, managed-media disposition, notification actor/target omission, and notification-specific source-plan semantics are resolved. They do not authorize graph, action, received-activity, notification, or media projection expansion.

## Future validation requirements

Any later implementation must include evidence appropriate to its exact table boundary, including:

- deleted owner behavior;
- outgoing versus incoming edge selection;
- permanent exclusion of incoming blocks;
- other-user private-field exclusion;
- authored-only comments and reactions;
- notification actor/target absence, closed type/target parsing, 5,000-row overflow, deterministic ordering, deleted-owner behavior, and repeatable-read consistency;
- deleted/private/blocked counterpart behavior where counterpart/target data exists;
- source bounds and deterministic ordering;
- one read-only repeatable-read snapshot;
- absence of internal IDs, idempotency/dedupe keys and managed-media internals.

Source decision completion does not authorize route activation, assembly, archive generation, secure delivery, provider execution, deployment or production use.
