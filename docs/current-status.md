# Smart Fitness Backend Current Status

Updated: 2026-08-06

## Verified repository baseline

Verified before the Social notification source-plan slice, then refreshed after the CI infrastructure merge:

- backend `main`: `053a037ae2dff3b9f62afdf2e3d71fae3e206c5b`;
- mobile `main`: `9f850036142fd72bc8cb76a3beaf756989ad0b38`;
- backend PR #170 added the executable Social ownership audit;
- backend PR #171 added the bounded own-profile/own-post source without registering a complete Social projection;
- backend PR #172 resolved managed-media disposition as separate notice-only mixed-policy data;
- backend PR #173 resolved notification actor/target representation while preserving disclosure and source blocking;
- mobile PR #452 synchronized the canonical roadmap to that decision;
- backend PR #176 and mobile PR #453 moved required CI workflows to repository-level Hermes self-hosted runners;
- backend PR #174 is the only open project pull request at this checkpoint.

Always re-check both repositories and open pull requests before work. This file records a checkpoint, not a live Git query.

## Source state

Backend source contains:

- ownership-safe revisioned synchronization for the full current mobile entity set;
- deterministic and structured Nutrition, Strength, Safety & Recovery, and Combined Coach flows;
- provider-neutral capability gates and safe disabled defaults;
- account deletion and durable deletion-receipt recovery;
- executable technical, retention, and privacy inventories;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation and optional route composition;
- durable PostgreSQL export-attempt limiting;
- six complete ownership-safe export projections:
  - `profile_and_account_metadata`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `nutrition_and_meal_data`;
  - `workouts_programs_and_exercises`;
  - `coach_reviews_proposals_and_run_history`;
- one bounded non-surface Social source, `social_profile_and_authored_posts`.

The registered Social candidate surface `social_relationships_and_account_activity` is not an implemented projection.

## Social audit and bounded source state

The executable audit covers all eight current Social candidate tables and keeps:

- own `social_profiles` rows implemented only through the bounded source;
- active own `social_workout_posts` implemented only through the bounded source;
- follows, requests, blocks, reactions, comments, and notifications blocked on explicit third-party, counterpart, target, inaccessible-record, or remaining table-bound decisions;
- incoming block disclosure permanently prohibited;
- `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = false`.

The bounded source includes only:

- own username, display name, bio, visibility, and timestamps;
- active own posts rebuilt through a strict version-1 workout snapshot parser;
- one read-only repeatable-read transaction;
- a fail-closed 1,000-post bound.

It excludes avatar/media values, graph edges, other-user fields, received activity, action targets, notifications, internal IDs, revisions, idempotency keys, and raw JSON. It uses a source ID and explicitly records `fullSurfaceProjectionAllowed: false`.

## Resolved managed-media disposition

Decision `managed_media_notice_only` assigns profile avatar and workout-post media bindings to the separate registered `managed_media_metadata` surface.

The decision requires:

- `notice_only` disposition;
- `mixed_policy_review` row scope;
- exclusion from owned-content and raw Social relationship/activity sources;
- no raw URL, managed asset ID, public descriptor, object key, hash, provider/model field, moderation/OCR signal, reviewer state, appeal, legal hold, cleanup, delivery, lease, or retention internal;
- export of eligible non-media profile/post content even when media is missing, deleted, rejected, failed, or unavailable;
- no internal-ID or raw-URL fallback.

The seven managed-media governance tables remain notice-only. A reviewed notice projection, binary export, public wording, provider evidence, archive, and delivery path are not implemented. `SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED` remains `false`.

## Resolved notification representation

Decision `notification_metadata_without_actor_or_target` defines only the maximum shape of a future notification record:

- one of the four closed notification types;
- read timestamp;
- creation timestamp.

Actor and target representation are always omitted. Actor/recipient IDs, actor profile/display fields, post/comment IDs and content, dedupe keys, and delivery metadata remain excluded. Actor or target deletion, blocking, privacy changes, or inaccessibility have no representation effect because actor/target data is absent.

The decision does not approve received-notification disclosure. `receivedActivityDisclosure` remains `blocked` and `sourceImplementationAllowed` remains `false`.

## Resolved notification source-plan semantics

Decision `notification_bounded_repeatable_read_source_plan` defines deterministic technical requirements without adding a query:

- active authenticated owner verification;
- rows selected only where the owner is the recipient;
- one read-only `REPEATABLE READ` PostgreSQL transaction;
- deterministic order by `created_at` ascending, then internal notification ID ascending;
- the internal tie-breaker is never exported;
- fail-closed maximum of 5,000 eligible rows;
- no silent truncation, continuation token, or independently committed page;
- closed notification-type and type-specific target-shape validation;
- self-actor rejection;
- owner deletion/missing-owner and PostgreSQL isolation evidence required before implementation.

Notification-specific bounds and snapshot semantics are no longer unresolved. The only notification-specific blocker is whether received third-party notification metadata is disclosed at all. Source implementation remains `false`.

The global Social deterministic-bounds blocker remains because follows, requests, blocks, comments, and reactions do not yet have complete table-specific plans.

Evidence:

- `src/privacy/data-access-export-social-notification-source-plan.ts`;
- `src/privacy/data-access-export-social-notification-disposition.ts`;
- `tests/data-access-export-social-audit.test.ts`;
- `docs/privacy/data-access-export-social-notification-source-plan.md`.

## Cross-repository roadmap

The canonical implementation plan estimates approximately:

- completed: 89%;
- remaining: 11%.

Active packages remain:

1. P9-B3 provider/environment retention evidence — blocked on exact operational evidence.
2. P9-C consent and analytics prerequisites — every collection path remains disabled.
3. P9-D privacy-facing controls and policy evidence — six complete projections, bounded Social owned-content source, notice-only media disposition, actor/target-free notification representation, and bounded notification source plan.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

These decisions do not increase the complete projection count or activate a route.

## Next safe Social boundary

Do not treat the remaining Social tables as one implementation task.

The next slice must resolve exactly one remaining audit decision with a conservative representation and tests. Candidate decisions include:

- whether minimized actor/target-free notification metadata is disclosed at all;
- counterpart representation for outgoing relationships without internal IDs or private fields;
- incoming relationship/request third-party disclosure;
- target representation for comments/reactions authored by the owner;
- deleted, blocked, private, and inaccessible target behavior for owner-authored actions;
- deterministic bounds and snapshot semantics for one exact remaining graph/action table boundary.

Incoming block disclosure remains permanently prohibited. Received third-party activity is not automatically owner-authored export data.

## Disabled or authorization-gated

The following remain disabled, absent from default production composition, or require direct authorization:

- provider-backed production activation;
- analytics, crash collection, performance telemetry, attribution, and advertising tracking;
- complete Social projection implementation;
- notification source implementation and received-activity disclosure;
- managed-media notice projection or binary export;
- public data-access export assembly, archive generation, secure delivery, and mobile UI;
- worker scheduling and provider lifecycle proof;
- backend deployment and production migration execution;
- destructive cleanup;
- credential, DNS, provider-account, or production-environment changes.

Source decision completion must not be described as deployed or production-verified behavior.

## Validation boundary

Required source validation:

```bash
npm run lint
npm run format:check
npm run build
npm test
```

The exact final head must also pass migration/schema, PostgreSQL Social/Sync, production health, and account-deletion receipt workflows. This decision adds no database query or migration.
