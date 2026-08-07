# Social follow-request export disposition

Updated: 2026-08-07

## Decision

Decision ID: `incoming_follow_requests_permanently_excluded`.

For `social_follow_requests`, requests received from another user are treated as received third-party relationship data and are permanently excluded from account data-access export.

Only rows where the authenticated owner is the requester remain candidates for a later owner-authored request export decision.

## Resulting row scope

The audit row selection narrows from `owner_is_actor_or_subject` to `owner_is_actor_only`.

The candidate outgoing representation remains limited to:

- relationship direction;
- creation timestamp;
- update timestamp.

This slice does not decide counterpart identity representation, whether resolved/removed request history should exist in export, or deterministic bounds and snapshot semantics.

## Permanent exclusions

The follow-request export boundary excludes:

- internal primary keys;
- account ownership IDs;
- incoming follow requests;
- counterpart private profile fields.

No username, display name, profile snapshot, internal user ID, or other counterpart identity is approved by this decision.

## Remaining blockers

For `social_follow_requests`, the remaining unresolved decisions are:

- `counterpart_identity_representation`;
- `resolved_request_history_semantics`;
- `deterministic_bounds_and_snapshot_semantics`.

`sourceImplementationAllowed` remains `false` and the complete Social projection remains blocked.

## Explicit non-scope

This decision adds no query, repository, DTO, route, migration, source implementation, archive, delivery path, mobile UI, deployment, or production activation.
