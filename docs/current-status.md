# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified after backend PR #169 and mobile PR #448:

- backend `main` before this audit slice: `d5b2f887de43988dba16144859c276acf20351b4`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- backend PR #168 merged the sixth ownership-safe projection, `coach_reviews_proposals_and_run_history`;
- backend PR #169 added strict parent-run/child-stage lifecycle validation;
- mobile PR #448 synchronized the canonical roadmap and made a Social schema/privacy audit the next safe slice;
- no open mobile or backend pull requests existed before this branch was created.

Always re-check both repositories and open pull requests before work. This file records a checkpoint, not a live Git query.

## Source state

Backend source contains:

- ownership-safe revisioned synchronization for the full current mobile entity set;
- deterministic and structured Nutrition, Strength, Safety & Recovery, and Combined Coach flows;
- provider-neutral capability gates and safe disabled defaults;
- account deletion and durable deletion-receipt recovery;
- executable technical and operational-retention inventories;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation and route composition;
- durable PostgreSQL export-attempt limiting;
- six ownership-safe export projections:
  - `profile_and_account_metadata`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `nutrition_and_meal_data`;
  - `workouts_programs_and_exercises`;
  - `coach_reviews_proposals_and_run_history`.

The Coach projection reads owner-scoped runs and stages in one repeatable-read transaction. It explicitly parses all nine current request types into a smaller history DTO and excludes raw request/context/result/stage payloads, provider/model metadata, idempotency, internal IDs, revisions, hidden reasoning, and raw error details.

Lifecycle validation requires status-appropriate stage timestamps, prevents active stages under queued runs, prevents unfinished stages under terminal runs, and rejects stage timestamps outside the parent run window.

All projections remain separate from preparation, route activation, multi-surface assembly, archive generation, secure delivery, and mobile UI.

## Cross-repository roadmap

The canonical implementation plan estimates approximately:

- completed: 89%;
- remaining: 11%.

Active packages remain:

1. P9-B3 provider/environment retention evidence — blocked on exact operational inputs and evidence.
2. P9-C consent and analytics prerequisites — all collection remains disabled.
3. P9-D privacy-facing controls and policy evidence — source-only export controls and projections are active.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

The Social audit does not reorder those priorities or mark another projection complete.

## Social export audit state

The registered candidate surface `social_relationships_and_account_activity` is not approved for projection implementation.

The executable audit contract covers exactly:

- `social_profiles`;
- `social_follows`;
- `social_follow_requests`;
- `social_blocks`;
- `social_workout_posts`;
- `social_workout_reactions`;
- `social_workout_comments`;
- `social_notifications`.

Key decisions:

- own-profile and own-post source planning may proceed only with strict allowlists and without managed-media internals;
- graph edges must distinguish the authenticated user as actor versus subject;
- incoming block relationships are permanently excluded;
- reactions and comments are candidate only when authored by the authenticated user;
- notifications are received by the user but contain third-party actor/target data and remain blocked;
- internal account/content IDs, idempotency/dedupe keys, managed-media asset IDs, source-workout IDs/revisions and other-user private fields are excluded;
- the full projection remains blocked on counterpart representation, received third-party activity, media disposition, inaccessible/deleted targets and deterministic snapshot/bound decisions.

Moderation, rate-limit and managed-media governance tables remain notice-only or mixed-policy surfaces and must not be folded into the raw Social projection.

Evidence: `docs/privacy/data-access-export-social-audit.md`.

## Disabled or authorization-gated

The following remain disabled, absent from default production composition, or require direct authorization:

- provider-backed production activation;
- analytics, crash collection, performance telemetry, attribution, and advertising tracking;
- public data-access export assembly, archive generation, secure delivery, and mobile UI;
- worker scheduling and provider lifecycle proof;
- backend deployment and production migration execution;
- destructive cleanup;
- credential, DNS, provider-account, or production-environment changes.

Source audit completion must not be described as projection completion, deployment or production-verified behavior.

## Validation boundary

Required source validation for this TypeScript slice:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

A future Social projection additionally requires PostgreSQL evidence for directional edge selection, permanent incoming-block exclusion, authored-only actions, other-user private-field exclusion, deleted/private/blocked counterpart behavior, every source bound and repeatable-read snapshot consistency.
