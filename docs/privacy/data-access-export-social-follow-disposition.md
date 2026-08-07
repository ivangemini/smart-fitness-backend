# Social follow export disposition

Updated: 2026-08-07

## Decision

Decision ID: `incoming_follow_relationships_permanently_excluded`.

For `social_follows`, incoming follower relationships are treated as received third-party relationship data and are permanently excluded from account data-access export.

Only rows where the authenticated owner is the follower remain candidates for a later owner-authored relationship export decision.

## Resulting row scope

The audit row selection narrows from `owner_is_actor_or_subject` to `owner_is_actor_only`.

The candidate outgoing representation remains limited to:

- relationship direction;
- creation timestamp.

This slice does not decide how, or whether, the followed counterpart is represented. It also does not define deterministic bounds or snapshot semantics.

## Permanent exclusions

The relationship export boundary excludes:

- internal primary keys;
- account ownership IDs;
- incoming follower relationships;
- counterpart private profile fields.

No username, display name, profile snapshot, internal user ID, or other counterpart identity is approved by this decision.

## Remaining blockers

For `social_follows`, the remaining unresolved decisions are:

- `counterpart_identity_representation`;
- `deterministic_bounds_and_snapshot_semantics`.

`sourceImplementationAllowed` remains `false` and the complete Social projection remains blocked.

## Explicit non-scope

This decision adds no query, repository, DTO, route, migration, source implementation, archive, delivery path, mobile UI, deployment, or production activation.
