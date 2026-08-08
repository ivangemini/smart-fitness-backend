# Social workout-activity target disposition

Updated: 2026-08-07

## Decisions

Target-reference decision ID: `workout_activity_target_reference_omitted`.

Target-lifecycle decision ID: `workout_activity_requires_readable_target_at_snapshot`.

For owner-authored `social_workout_reactions` and `social_workout_comments`, account data-access export must not identify the target workout post or its author.

The target post ID is an internal relational key only and is never exported. No target username, display name, profile snapshot, post caption, workout snapshot, or other target representation is approved.

## Readable-target lifecycle boundary

Reaction/comment creation already requires `SocialWorkoutPostService.get(...)` to succeed for the acting user. That path rejects missing or soft-deleted posts, blocked relationships, and private profiles the viewer cannot read. Blocking also clears reactions and comments between the two users transactionally.

Rows can still remain after a post later becomes soft-deleted or after access changes without a block, such as a private-profile follow relationship ending. The export therefore applies the same privacy boundary at the export snapshot: owner-authored activity is eligible only while its target post remains readable to the owner.

If the target is deleted, moderation-restricted, private and no longer readable, blocked, or otherwise inaccessible at the snapshot, the activity row is excluded fail-closed. The export never reconstructs the target or uses historical visibility to keep the activity eligible.

## Per-table maximum representation

For reactions, the candidate representation is limited to:

- reaction creation timestamp.

For comments, the candidate representation is limited to:

- owner-authored comment body;
- comment creation timestamp.

The target post and target author remain omitted even when the target is readable.

## Resulting audit state

Both activity tables now have their policy decisions resolved. They are not yet `bounded_projection_ready`, because deterministic bounds and snapshot/source semantics have not been defined. Their audit readiness is therefore `blocked_source_plan`, not `blocked_policy_decision`.

The remaining activity blocker is:

- `deterministic_bounds_and_snapshot_semantics`.

## Explicit non-scope

No query, repository, DTO, route, migration, source implementation, archive, delivery path, mobile UI, deployment, moderation behavior, or production activation is added. Source implementation remains disabled.
