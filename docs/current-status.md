# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified before the workout export projection slice:

- backend `main`: `0685ad1ad45106fa3647a7cf950b0c34736fa9c2`;
- mobile `main`: `5669c445000c4e6d3782826049d16feb78975858`;
- no open mobile or backend pull requests;
- the canonical mobile implementation plan recorded four ownership-safe export projections.

Always re-check both repositories and open pull requests before work. This file records a checkpoint, not a live Git query.

## Source state

Backend source contains:

- ownership-safe revisioned synchronization for the full current mobile entity set;
- custom-exercise, meal-template, and Nutrition-library sync;
- deterministic and structured Nutrition, Strength, Safety & Recovery, and Combined Coach flows;
- provider-neutral capability gates and safe disabled defaults;
- Social and managed-media source boundaries;
- account deletion and durable deletion-receipt recovery;
- executable technical data inventory;
- operational retention contracts;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation and route composition;
- durable PostgreSQL export-attempt limiting;
- five ownership-safe export projections:
  - `profile_and_account_metadata`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `nutrition_and_meal_data`;
  - `workouts_programs_and_exercises`.

The workout projection reads six owner-scoped tables in one repeatable-read transaction, strictly parses JSON-backed templates/programs/custom exercises, rebuilds sessions from normalized exercises and sets, excludes internal identifiers and metadata, and fails closed on malformed relationships or source-bound overflow.

All projections remain separate from preparation, route activation, multi-surface assembly, archive generation, secure delivery, and mobile UI.

## Cross-repository roadmap

The canonical implementation plan previously estimated approximately:

- completed: 89%;
- remaining: 11%.

Active packages remain:

1. P9-B3 provider/environment retention evidence — blocked on exact operational inputs and evidence.
2. P9-C consent and analytics prerequisites — all collection remains disabled.
3. P9-D privacy-facing controls and policy evidence — source-only export controls and projections are active.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

After this backend slice merges, the mobile implementation plan must be synchronized from four to five implemented projections.

## Remaining candidate export surfaces

Source projections are still absent for:

- `coach_reviews_proposals_and_run_history`;
- `social_relationships_and_account_activity`.

`managed_media_metadata`, `sync_conflict_and_recovery_metadata`, and `provider_and_operational_copies` remain notice-only or mixed-policy surfaces rather than raw candidate projections.

## Disabled or authorization-gated

The following remain disabled, absent from default production composition, or require direct authorization:

- provider-backed production activation;
- product analytics, crash collection, performance telemetry, attribution, and advertising tracking;
- public data-access export assembly, archive generation, secure delivery, and mobile UI;
- worker scheduling and provider lifecycle proof;
- backend deployment and production migration execution;
- destructive cleanup;
- credential, DNS, provider-account, or production-environment changes.

Source completion must not be described as deployed or production-verified behavior.

## Validation boundary

Required source validation for this TypeScript slice:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

Focused PostgreSQL evidence must additionally cover owner isolation, deleted owners/tombstones, source bounds, malformed relationships, and repeatable-read snapshot consistency.

Physical offline/restart, second-device, provider, lifecycle, deployment, and release evidence remain separate.
