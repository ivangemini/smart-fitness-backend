# Social workout-activity target disposition

Updated: 2026-08-07

## Decision

Decision ID: `workout_activity_target_reference_omitted`.

For owner-authored `social_workout_reactions` and `social_workout_comments`, account data-access export must not identify the target workout post or its author.

The target post ID is an internal relational key only and is never exported. No target username, display name, profile snapshot, post caption, workout snapshot, or other target representation is approved by this decision.

## Per-table maximum representation

For reactions, the candidate representation remains limited to:

- reaction creation timestamp.

For comments, the candidate representation remains limited to:

- owner-authored comment body;
- comment creation timestamp.

The export therefore describes the owner's own activity without disclosing a third party or reconstructing the target content.

## Remaining lifecycle decision

This decision does not determine whether an owner-authored reaction/comment remains exportable when the target post is deleted, moderation-restricted, otherwise inaccessible, or its author is unavailable.

That remains `deleted_or_inaccessible_target_semantics` and must be resolved independently before either table can become projection-ready.

Deterministic bounds and snapshot semantics also remain unresolved for these activity tables.

## Explicit non-scope

No query, repository, DTO, route, migration, source implementation, archive, delivery path, mobile UI, deployment, moderation behavior, or production activation is added. Source implementation remains disabled.
