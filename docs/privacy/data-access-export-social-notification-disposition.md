# Social notification data-access representation

Status: P9-D executable privacy decision; notification source implementation remains blocked.

Decision ID: `notification_metadata_without_actor_or_target`.

## Decision

A future user-facing Social notification record may contain only:

- the closed notification type;
- read timestamp;
- creation timestamp.

Actor and target representation are always omitted. The record must not include or derive:

- actor account ID, username, display name, avatar, bio, visibility, or other profile fields;
- post or comment ID;
- post title, caption, workout snapshot, media, author, or creation timestamp;
- comment body or author;
- recipient account ID;
- dedupe key or internal delivery metadata.

Actor deletion, blocking, profile removal, or profile changes have no effect on the representation because no actor data is exported. Target deletion, privacy changes, blocking, or inaccessibility likewise have no effect because no target data is exported.

## Closed notification types

The decision covers exactly the registered source types:

- `follow_request`;
- `follow_accepted`;
- `workout_reaction`;
- `workout_comment`.

Unknown notification types are not allowed to enter a future projection.

## What remains blocked

This decision does not approve disclosure of received third-party activity.

A notification row proves that another person performed an action affecting the authenticated user. Whether those rows belong in the user's data-access response remains a separate policy decision. Source implementation also remains blocked until deterministic bounds, ordering, repeatable-read snapshot behavior, deleted-owner behavior, and PostgreSQL isolation evidence are defined.

The executable contract therefore keeps:

- `receivedActivityDisclosure: blocked`;
- `sourceImplementationAllowed: false`;
- global `third_party_received_activity_disclosure` blocking;
- global deterministic bounds/snapshot blocking.

## Executable contract

Source:

- `src/privacy/data-access-export-social-notification-disposition.ts`;
- `src/privacy/data-access-export-social-audit.ts`.

Evidence:

- `tests/data-access-export-social-audit.test.ts`.

The guards require:

- exact agreement with `SOCIAL_NOTIFICATION_TYPES`;
- exact allowlist of `notification_type`, `read_at`, and `created_at`;
- `owner_is_subject_only` row scope;
- actor and target representation set to `omit`;
- actor and target lifecycle semantics set to `no_export_effect`;
- received-activity disclosure and source implementation remaining blocked;
- internal IDs, dedupe keys, actor profile data, target data, and delivery metadata remaining excluded;
- complete Social projection implementation remaining blocked.

## Authorization boundary

This decision adds no notification query, DTO, projection, route, archive, audit record, delivery path, mobile UI, deployment, migration, or production activation. It does not approve notification disclosure or public privacy wording.
