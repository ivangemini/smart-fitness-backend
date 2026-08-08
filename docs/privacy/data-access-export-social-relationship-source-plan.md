# Social relationship export source plan

Updated: 2026-08-08

## Decision

Decision ID: `outgoing_social_relationships_bounded_repeatable_read_source_plan`.

This contract defines deterministic source semantics for the current outgoing `social_follows` and current pending outgoing `social_follow_requests` candidates. It does not implement a source.

## Snapshot boundary

Any later source must:

- verify an active authenticated owner;
- read both relationship tables in one read-only PostgreSQL transaction;
- use `REPEATABLE READ` isolation;
- select only rows where the owner is the actor/requester;
- preserve one shared snapshot across both relationship tables;
- avoid joining Social profiles because counterpart identity is omitted.

## Deterministic ordering and bounds

Outgoing follows:

- order by `created_at` ascending, then internal follow ID ascending;
- maximum 5,000 eligible rows.

Current pending outgoing follow requests:

- order by `created_at` ascending, then internal request ID ascending;
- maximum 5,000 eligible rows.

Internal IDs are deterministic tie-breakers only and are never exported.

If either table exceeds its bound, the entire relationship source must fail closed. No silent truncation, continuation token, independently committed page, or partial relationship result is allowed.

## Representation invariants

The source plan preserves all previously resolved policy boundaries:

- incoming follows remain permanently excluded;
- incoming follow requests remain permanently excluded;
- resolved or removed follow-request history is not synthesized;
- counterpart identity remains omitted;
- no counterpart profile join or historical identity reconstruction is required.

## Resulting audit state

`social_follows` and `social_follow_requests` become `bounded_projection_ready` at the audit-contract level.

This does not make the complete Social projection implementation-ready because workout reaction/comment source-plan semantics remain separate work.

## Explicit non-scope

No query, repository implementation, DTO, route, migration, archive, delivery path, mobile UI, deployment, provider activation, or production action is added. `sourceImplementationAllowed` remains `false`.
