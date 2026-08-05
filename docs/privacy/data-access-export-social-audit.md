# Social Data-Access Export Ownership Audit

Updated: 2026-08-05

## Scope

This document audits the source boundary for the registered candidate surface `social_relationships_and_account_activity`.

It does not implement a projection, query, route, assembly adapter, archive, delivery path or mobile UI. The default production composition remains unchanged and the export route remains unavailable.

## Verified source baseline

Audited against:

- backend `main`: `d5b2f887de43988dba16144859c276acf20351b4`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- no open mobile or backend pull requests before this audit branch.

Reviewed source boundaries include:

- the executable backend data inventory;
- the data-access export table-policy registry;
- Social profile, graph, workout-post, reaction, comment and notification schemas;
- authenticated Social routes and current relationship APIs;
- moderation, rate-limit and managed-media separation already present in the registry.

## Core finding

A table-level `authenticated_user` label is not sufficient to define row ownership for Social data.

Several Social rows join two people or represent an action by one person delivered to another. A future projection must distinguish:

- the authenticated user as author/actor;
- the authenticated user as recipient/subject;
- data authored by another person;
- a current public counterpart identity versus internal account IDs;
- safety-sensitive relationships that must not be disclosed in the reverse direction;
- managed-media references that belong to a separate notice-only surface.

Until those decisions are complete, the full Social projection remains blocked.

## Table decisions

### `social_profiles`

Candidate row scope:

- the authenticated user's own row only.

Potential allowlist:

- username;
- display name;
- bio;
- visibility;
- created and updated timestamps.

Excluded:

- internal row and account IDs;
- managed-media asset IDs;
- raw avatar URL until managed-avatar export versus notice-only behavior is decided.

Bounded source planning may proceed independently, but managed-avatar representation remains unresolved.

### `social_follows`

Candidate rows may place the authenticated user on either side of the edge:

- outgoing: the user follows another account;
- incoming: another account follows the user.

The relationship direction and timestamp are user-relevant. Counterpart identity representation and disclosure of incoming third-party activity remain policy decisions. Internal user IDs and private profile fields are prohibited.

### `social_follow_requests`

The same directional split is required:

- outgoing requests authored by the user;
- incoming requests authored by another person.

Counterpart identity, incoming-request disclosure, and resolved-request history semantics remain unresolved. No projection implementation is approved.

### `social_blocks`

Only rows where the authenticated user is the blocker may ever be considered.

Rows where the authenticated user is the blocked party are explicitly excluded. Revealing an incoming block would expose another person's safety decision and could facilitate harassment or circumvention.

Even for outgoing blocks, counterpart representation must not use internal user IDs or private profile fields.

### `social_workout_posts`

Only active posts authored by the authenticated user are candidate source rows.

Potential allowlist:

- a strictly parsed workout snapshot;
- caption;
- creation timestamp.

Excluded:

- internal row/account IDs;
- source workout-session ID and revision;
- idempotency key;
- managed-media asset ID;
- raw deleted-row state.

Managed post media and deleted-post history semantics remain separate decisions.

### `social_workout_reactions`

Only reactions authored by the authenticated user are candidate actions.

The internal post ID cannot be exported. A privacy-safe representation of the target post and behavior for deleted, blocked, private or otherwise inaccessible targets remain unresolved.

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

A privacy-safe target-post reference and inaccessible-target behavior remain unresolved.

### `social_notifications`

Notifications are received by the authenticated user but usually describe an action authored by another person.

Potential user-facing fields are limited to:

- bounded notification type;
- read timestamp;
- creation timestamp.

Actor identity, target-post/comment representation and behavior after actor blocking/deletion remain unresolved. Internal IDs, dedupe keys and delivery metadata are excluded.

## Already separated surfaces

The following remain outside the raw Social relationship/activity candidate:

- `social_write_rate_limits` — notice-only anti-abuse state;
- reports, moderation actions/restrictions/runs — mixed-policy provider/operational copies;
- media assets, cleanup operations, appeals, legal holds, review actions and evidence exports — managed-media notice-only/mixed-policy data.

They must not be pulled into a Social projection to make it appear complete.

## Executable guard

`src/privacy/data-access-export-social-audit.ts` records:

- every current candidate table exactly once;
- row-selection direction;
- bounded allowlisted data classes;
- excluded internal, third-party, safety and managed-media classes;
- unresolved decisions;
- global `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = false`.

Focused tests require exact agreement with the registered Social candidate table set and permanently guard against incoming block disclosure.

## Required decisions before implementation

The full projection remains blocked until all of the following are resolved:

1. counterpart identity representation without internal account IDs or private fields;
2. treatment of incoming third-party relationship/activity data;
3. managed avatar and post-media export versus notice-only disposition;
4. deleted, blocked, private and inaccessible target semantics;
5. deterministic row bounds, ordering and repeatable-read snapshot behavior;
6. strict post-snapshot parsing and historical schema support;
7. exact output grouping for own profile, authored content, outgoing actions and received activity;
8. cross-user isolation and absence of reverse block disclosure.

## Future validation requirements

Any later implementation must include PostgreSQL evidence for:

- deleted owner behavior;
- outgoing versus incoming edge selection;
- permanent exclusion of incoming blocks;
- other-user private-field exclusion;
- authored-only comments and reactions;
- notification actor/target minimization;
- deleted/private/blocked counterpart behavior;
- source bounds for every table;
- deterministic ordering;
- one read-only repeatable-read snapshot;
- malformed workout-post snapshots;
- absence of internal IDs, idempotency/dedupe keys and managed-media internals.

Source audit completion does not authorize route activation, assembly, archive generation, secure delivery, provider execution, deployment or production use.
