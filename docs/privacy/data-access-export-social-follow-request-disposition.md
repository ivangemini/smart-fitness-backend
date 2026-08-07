# Social follow-request export disposition

Updated: 2026-08-07

## Decisions

Incoming disclosure decision ID: `incoming_follow_requests_permanently_excluded`.

History decision ID: `resolved_follow_request_history_not_synthesized`.

For `social_follow_requests`, requests received from another user are treated as received third-party relationship data and are permanently excluded from account data-access export.

Only rows where the authenticated owner is the requester remain candidates for a later owner-authored request export decision.

## Current-state-only semantics

The export boundary represents only current pending outgoing request rows that exist at the snapshot.

Resolved or removed request history is not synthesized. This matches the active persistence lifecycle: approval, rejection, unfollow cleanup, and block cleanup delete request rows rather than moving them to an archive/history table. Approval may create a normal follow relationship, but that follow is governed separately by the `social_follows` export policy.

The export must not infer historical requests from notifications, follows, timestamps, logs, or other secondary state.

## Resulting row scope

The audit row selection is `owner_is_actor_only`.

The candidate outgoing representation remains limited to:

- relationship direction;
- creation timestamp;
- update timestamp.

This slice does not decide counterpart identity representation or deterministic bounds and snapshot semantics.

## Permanent exclusions

The follow-request export boundary excludes:

- internal primary keys;
- account ownership IDs;
- incoming follow requests;
- resolved or removed request history;
- counterpart private profile fields.

No username, display name, profile snapshot, internal user ID, or other counterpart identity is approved by these decisions.

## Remaining blockers

For `social_follow_requests`, the remaining unresolved decisions are:

- `counterpart_identity_representation`;
- `deterministic_bounds_and_snapshot_semantics`.

`sourceImplementationAllowed` remains `false` and the complete Social projection remains blocked.

## Explicit non-scope

These decisions add no query, repository, DTO, route, migration, source implementation, archive, delivery path, mobile UI, deployment, or production activation.
