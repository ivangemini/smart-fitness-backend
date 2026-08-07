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

## Resolved source-plan semantics

The same reviewed slice also defines the bounded technical plan for any future outgoing-block source:

- active authenticated owner verification;
- exact selection where the owner is the actor;
- one read-only `REPEATABLE READ` PostgreSQL transaction;
- deterministic order by `created_at` ascending, then internal block ID ascending;
- the internal tie-breaker is never exported;
- fail-closed maximum of 5,000 eligible rows;
- no silent truncation or independently committed pagination;
- incoming block disclosure remains permanently excluded;
- counterpart identity remains omitted.

The policy and deterministic source-plan decisions are therefore resolved for `social_blocks`. `SOCIAL_BLOCK_REMAINING_BLOCKERS` is empty.

This still does not approve a source implementation. PostgreSQL ownership-isolation, overflow, deleted-owner, and concurrent-snapshot evidence must accompany any later implementation change. `sourceImplementationAllowed` remains `false`.

## Resulting audit state

- row selection remains `owner_is_actor_only`;
- incoming block disclosure remains permanently prohibited;
- counterpart representation is resolved as `omit`;
- deterministic bounds and snapshot semantics are resolved for `social_blocks`;
- `social_blocks` is `bounded_projection_ready` at the audit-contract level only;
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
