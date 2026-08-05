# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified before the Social managed-media disposition slice:

- backend `main`: `be3548f0266f819324170e24bc4d5d66bdf10189`;
- mobile `main`: `1960315fb9befe1a9ad8d34c1cce8b16983eb5d7`;
- backend PR #170 added the executable Social ownership audit;
- backend PR #171 added the bounded own-profile/own-post source without registering a complete Social projection;
- mobile PR #450 synchronized the canonical roadmap to that bounded source;
- no open mobile or backend pull requests existed before this branch.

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

- own `social_profiles` rows ready and implemented through the bounded source;
- active own `social_workout_posts` ready and implemented through the bounded source;
- follows, requests, blocks, reactions, comments, and notifications blocked on explicit third-party, counterpart, target, and safety decisions;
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

Evidence:

- `src/privacy/data-access-export-social-media-disposition.ts`;
- `tests/data-access-export-social-audit.test.ts`;
- `docs/privacy/data-access-export-social-media-disposition.md`.

## Cross-repository roadmap

The canonical implementation plan estimates approximately:

- completed: 89%;
- remaining: 11%.

Active packages remain:

1. P9-B3 provider/environment retention evidence — blocked on exact operational evidence.
2. P9-C consent and analytics prerequisites — every collection path remains disabled.
3. P9-D privacy-facing controls and policy evidence — six complete projections, bounded Social owned-content source, and resolved notice-only media disposition.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

The managed-media decision does not increase the complete projection count or activate a route.

## Next safe Social boundary

Do not treat the remaining Social tables as one implementation task.

The next slice must resolve exactly one remaining audit decision with a conservative representation and tests. Candidate decisions include:

- counterpart representation for outgoing relationships without internal IDs or private fields;
- incoming relationship/request third-party disclosure;
- target representation for comments/reactions authored by the owner;
- notification representation without actor or target disclosure;
- deleted, blocked, private, and inaccessible target behavior;
- deterministic bounds and snapshot semantics for one exact remaining table boundary.

Incoming block disclosure remains permanently prohibited. Received third-party activity is not automatically owner-authored export data.

## Disabled or authorization-gated

The following remain disabled, absent from default production composition, or require direct authorization:

- provider-backed production activation;
- analytics, crash collection, performance telemetry, attribution, and advertising tracking;
- complete Social projection implementation;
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
