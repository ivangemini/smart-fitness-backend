# Social block export disposition

Updated: 2026-08-07

## Decision

Decision ID: `outgoing_block_counterpart_identity_omitted`.

For `social_blocks`, only rows where the authenticated owner is the actor can ever be considered for account data-access export. Incoming block relationships remain permanently excluded.

The counterpart identity for an outgoing block is always omitted. The candidate user-facing representation is therefore limited to the outgoing block creation timestamp.

## Representation contract

The maximum future representation is:

- `outgoing_block_created_at`.

The representation permanently excludes:

- internal primary keys;
- owner or counterpart account IDs;
- the existence of incoming block relationships;
- counterpart username, display name, profile fields, or any other identity representation;
- counterpart private profile fields.

Counterpart deletion, privacy changes, blocking state, profile deletion, or inaccessibility have no export representation effect because the counterpart is not represented.

## Remaining blocker

This decision does not approve a source implementation.

Before an outgoing-block source can be implemented, a separate reviewed decision must define deterministic bounds and snapshot semantics for `social_blocks`, including:

- active-owner verification;
- exact row selection;
- transaction isolation and snapshot behavior;
- deterministic ordering and any internal tie-breaker;
- fail-closed maximum row count;
- overflow behavior;
- deleted-owner behavior;
- PostgreSQL evidence for ownership isolation, overflow, and concurrent snapshot consistency.

`sourceImplementationAllowed` remains `false`.

## Resulting audit state

- row selection remains `owner_is_actor_only`;
- incoming block disclosure remains permanently prohibited;
- counterpart representation is resolved as `omit`;
- `blocked_counterpart_identity_representation` is resolved for `social_blocks` only;
- `deterministic_bounds_and_snapshot_semantics` remains unresolved for `social_blocks`;
- follows and follow requests still retain their own counterpart-identity decisions;
- the global Social projection remains blocked and the complete projection count remains six.

## Explicit non-scope

This decision adds no:

- Social block query or repository;
- DTO or complete projection;
- route or schema;
- migration;
- multi-surface assembly;
- archive or delivery path;
- mobile UI;
- deployment or production activation.

The bounded `social_profile_and_authored_posts` source remains partial. Managed media remains notice-only. Received notification metadata remains permanently excluded.
