# Social Data-Access Export Ownership Audit

Updated: 2026-08-05

## Scope

This document audits the source boundary for the registered candidate surface `social_relationships_and_account_activity`.

It does not activate a route, assemble surfaces, generate an archive, deliver files, or expose a mobile UI. The default production composition remains unchanged and the export route remains unavailable.

## Verified source baseline

Reviewed for this decision against:

- backend `main` before this slice: `be3548f0266f819324170e24bc4d5d66bdf10189`;
- mobile `main`: `1960315fb9befe1a9ad8d34c1cce8b16983eb5d7`;
- backend PR #171 bounded the owned-profile/owned-post source without registering a complete Social projection;
- no open mobile or backend pull requests before this branch.

Reviewed source boundaries include:

- the executable backend data inventory;
- the data-access export table-policy registry;
- Social profile, graph, workout-post, reaction, comment and notification schemas;
- the bounded `social_profile_and_authored_posts` source;
- managed-media schemas and the existing `managed_media_metadata` notice-only registry surface;
- moderation, rate-limit and managed-media separation already present in the registry.

## Core finding

A table-level `authenticated_user` label is not sufficient to define row ownership for Social data.

Several Social rows join two people or represent an action by one person delivered to another. A future complete projection must distinguish:

- the authenticated user as author/actor;
- the authenticated user as recipient/subject;
- data authored by another person;
- a reviewed counterpart representation versus internal account IDs;
- safety-sensitive relationships that must not be disclosed in reverse;
- managed media from non-media Social content.

The managed-media disposition is now resolved conservatively as a separate notice-only surface. All remaining third-party, counterpart, target and inaccessible-record decisions continue to block the complete Social projection.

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

Notifications are received by the authenticated user but usually describe an action authored by another person.

Potential user-facing fields are limited to:

- bounded notification type;
- read timestamp;
- creation timestamp.

Actor representation, target representation and behavior after actor blocking/deletion remain unresolved. Internal IDs, dedupe keys and delivery metadata are excluded.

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

Focused tests require exact agreement with the registered Social candidate and managed-media governance table sets, preserve incoming-block exclusion, and prevent managed media from re-entering owned-content sources.

## Remaining decisions before complete projection implementation

The complete projection remains blocked until the following are resolved:

1. counterpart representation without internal account IDs or private fields;
2. treatment of incoming third-party relationship/activity data;
3. deleted, blocked, private and inaccessible target semantics;
4. deterministic row bounds, ordering and repeatable-read snapshot behavior for every remaining table;
5. exact output grouping for outgoing relationships, owner-authored actions and received activity;
6. cross-user isolation and absence of reverse block disclosure.

Strict own-post parsing and bounded own-profile/own-post snapshot semantics are already implemented. They do not authorize graph, action, received-activity, notification, or media projection expansion.

## Future validation requirements

Any later implementation must include evidence appropriate to its exact table boundary, including:

- deleted owner behavior;
- outgoing versus incoming edge selection;
- permanent exclusion of incoming blocks;
- other-user private-field exclusion;
- authored-only comments and reactions;
- notification actor/target minimization;
- deleted/private/blocked counterpart behavior;
- source bounds and deterministic ordering;
- one read-only repeatable-read snapshot;
- absence of internal IDs, idempotency/dedupe keys and managed-media internals.

Source decision completion does not authorize route activation, assembly, archive generation, secure delivery, provider execution, deployment or production use.
