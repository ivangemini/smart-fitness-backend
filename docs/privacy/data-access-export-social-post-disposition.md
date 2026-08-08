# Social workout-post export disposition

Updated: 2026-08-07

## Decision

Decision ID: `deleted_workout_posts_permanently_excluded`.

Account data-access export represents only the authenticated owner's current non-deleted Social workout posts. A post that has been user-deleted is permanently excluded from the export even while its soft-deleted database row remains retained for backend lifecycle purposes.

## Lifecycle evidence

`SocialWorkoutPostRepository.softDeleteOwned` writes `deletedAt` instead of physically deleting the row. User-facing post reads filter `deletedAt IS NULL`.

The existing bounded Social export source follows the same boundary: authored-post selection is owner-scoped and explicitly filters `deletedAt IS NULL` inside one read-only repeatable-read transaction.

The export must not recover or reconstruct deleted post snapshots or captions from retained soft-delete rows, moderation state, media state, notifications, comments, reactions, logs, or any other secondary source.

## Allowed current-state representation

For a current non-deleted authored post, the existing candidate representation remains limited to:

- strict workout snapshot;
- caption;
- creation timestamp.

## Permanent exclusions

The boundary excludes:

- internal primary keys;
- account ownership IDs;
- source workout session IDs and revisions;
- idempotency keys;
- managed media asset IDs;
- `deletedAt` or other deleted-row internal state;
- deleted post snapshots;
- deleted post captions.

## Resulting audit state

`deleted_post_history_semantics` is resolved and removed from the `social_workout_posts` audit blocker list. The table remains `bounded_projection_ready` under the existing source constraints.

This does not unblock the complete Social projection: relationship counterpart identity, reaction/comment target semantics, and remaining deterministic source-plan work are still separate blockers.

## Explicit non-scope

This decision changes no query, repository, DTO, route, migration, archive, delivery path, mobile UI, deployment, retention job, or production activation. `sourceImplementationAllowed` remains false for this disposition contract.
