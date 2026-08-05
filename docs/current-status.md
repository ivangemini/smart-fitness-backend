# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified before the final PR #171 review:

- backend `main`: `f840253791414abca044e85d4a50e78789699a14`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- backend PR #169 hardened Coach lifecycle integrity;
- backend PR #170 added the executable Social ownership audit and kept full Social projection implementation blocked;
- mobile PR #448 synchronized the canonical roadmap to six implemented ownership-safe projections;
- no mobile pull requests were open at this checkpoint.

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
  - `coach_reviews_proposals_and_run_history`.

The registered Social candidate surface `social_relationships_and_account_activity` is not an implemented projection.

## Social audit and bounded source state

The executable audit covers all eight current Social candidate tables and keeps:

- own `social_profiles` rows ready for bounded source planning;
- active own `social_workout_posts` ready for bounded source planning;
- follows, requests, blocks, reactions, comments, and notifications blocked on explicit third-party, counterpart, target, and safety decisions;
- `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = false`.

PR #171 implements only the audited owned-content source `social_profile_and_authored_posts`:

- own username, display name, bio, visibility, and timestamps;
- active own posts rebuilt through a strict version-1 workout snapshot parser;
- one read-only repeatable-read transaction;
- a fail-closed 1,000-post bound;
- no avatar URL, managed-media reference, graph edge, other-user field, received activity, comment/reaction target, notification, internal ID, revision, idempotency key, or raw JSON.

The output uses a source ID rather than the registered Social surface ID and explicitly records `fullSurfaceProjectionAllowed: false`. It is not included in the implemented-projection registry.

## Cross-repository roadmap

The canonical implementation plan estimates approximately:

- completed: 89%;
- remaining: 11%.

Active packages remain:

1. P9-B3 provider/environment retention evidence — blocked on exact operational evidence.
2. P9-C consent and analytics prerequisites — every collection path remains disabled.
3. P9-D privacy-facing controls and policy evidence — six complete projections plus audited partial Social source work.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

After backend PR #171 merges, mobile roadmap/status/handoff documents should record the bounded Social owned-content source without changing the six-projection count.

## Next safe Social boundary

Do not treat the remaining Social tables as one implementation task.

The next source slice must resolve one audit decision with an explicit conservative representation and tests. Candidate decisions include:

- counterpart identity representation for outgoing relationships without internal IDs or private fields;
- target representation for comments/reactions authored by the owner;
- notification representation without actor or target disclosure;
- managed avatar/post-media export versus notice-only treatment;
- deleted, blocked, private, and inaccessible target behavior.

Incoming block disclosure remains permanently prohibited. Received third-party activity is not automatically owner-authored export data.

## Disabled or authorization-gated

The following remain disabled, absent from default production composition, or require direct authorization:

- provider-backed production activation;
- analytics, crash collection, performance telemetry, attribution, and advertising tracking;
- full Social projection implementation;
- public data-access export assembly, archive generation, secure delivery, and mobile UI;
- worker scheduling and provider lifecycle proof;
- backend deployment and production migration execution;
- destructive cleanup;
- credential, DNS, provider-account, or production-environment changes.

Source completion must not be described as deployed or production-verified behavior.

## Validation boundary

Required source validation:

```bash
npm run lint
npm run format:check
npm run build
npm test
```

Focused PostgreSQL evidence must additionally cover owner and cross-user isolation, deleted owners and posts, strict snapshot failure, actual source-bound overflow, internal-field and raw-avatar exclusion, deterministic ordering, and one read-only repeatable-read snapshot.
