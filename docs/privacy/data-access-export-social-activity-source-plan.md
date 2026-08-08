# Social workout-activity export source plan

Updated: 2026-08-08

## Decision

Decision ID: `owner_authored_social_activity_bounded_repeatable_read_source_plan`.

This contract defines deterministic source semantics for owner-authored Social workout reactions and comments. It does not implement a source.

## Shared snapshot

Any later source must:

- verify an active authenticated owner;
- read reactions, comments, target-readability state, graph state and moderation visibility in one read-only PostgreSQL transaction;
- use `REPEATABLE READ` isolation;
- select only activity rows authored by the owner;
- preserve one shared snapshot across both activity tables and every eligibility check.

## Readable-target predicate

An activity row is eligible only when, in the same snapshot:

- its target post exists and is not soft-deleted;
- the target post is not moderation-restricted;
- the target author's Social profile exists and is not moderation-restricted;
- no block exists in either direction between owner and target author;
- for a private target author other than the owner, the owner currently follows that author.

If any predicate fails, the activity row is excluded. Historical visibility is never reconstructed.

The post ID, author identity, profile state, graph state and moderation state are eligibility-only internals and are never exported.

## Deterministic ordering and bounds

Owner-authored reactions:

- order by `created_at` ascending, then internal reaction ID ascending;
- maximum 5,000 eligible rows.

Owner-authored comments:

- order by `created_at` ascending, then internal comment ID ascending;
- maximum 5,000 eligible rows.

The 5,000-row bounds apply after the readable-target predicate. Internal IDs are deterministic tie-breakers only and are never exported.

If either eligible table exceeds its bound, the entire activity source must fail closed. Silent truncation, continuation tokens, independently committed pages, and partial results are prohibited.

## Output boundary

The maximum reaction representation remains:

- reaction creation timestamp.

The maximum comment representation remains:

- owner-authored comment body;
- comment creation timestamp.

Target post and author representation remain omitted.

## Resulting audit state

`social_workout_reactions` and `social_workout_comments` become `bounded_projection_ready` at the audit-contract level.

With the previously resolved profile, relationship, block, authored-post and notification decisions, the Social audit contract has no remaining policy/source-plan blockers. Complete projection implementation is still explicitly disabled pending a separate implementation slice and PostgreSQL evidence.

## Explicit non-scope

No query, repository implementation, DTO, route, migration, complete Social projection, archive, delivery path, mobile UI, deployment, provider activation, or production action is added. `sourceImplementationAllowed` remains `false`.
