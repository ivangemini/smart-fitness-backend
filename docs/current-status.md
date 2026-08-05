# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified before backend PR #171:

- backend `main`: `d5b2f887de43988dba16144859c276acf20351b4`;
- mobile `main`: `53a7f638ef4d94b98b998f088374f64b733c3f26`;
- backend PR #169 hardened Coach parent-run and child-stage lifecycle integrity;
- mobile PRs #447 and #448 synchronized the canonical roadmap and evidence to that backend baseline;
- no mobile pull requests were open when this Social slice was reviewed;
- backend PR #171 is the isolated Social projection branch described below.

Always re-check both repositories and open pull requests before work. This file records a checkpoint, not a live Git query.

## Source state

Backend source contains:

- ownership-safe revisioned synchronization for the full current mobile entity set;
- deterministic and structured Nutrition, Strength, Safety & Recovery, and Combined Coach flows;
- provider-neutral capability gates and safe disabled defaults;
- account deletion and durable deletion-receipt recovery;
- executable technical and operational-retention inventories;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation and optional route composition;
- durable PostgreSQL export-attempt limiting;
- seven ownership-safe export projections:
  - `profile_and_account_metadata`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `nutrition_and_meal_data`;
  - `workouts_programs_and_exercises`;
  - `coach_reviews_proposals_and_run_history`;
  - `social_relationships_and_account_activity`.

The Social projection reads the authenticated owner's profile, relationship graph, active authored posts, authored comments and reactions, aggregate engagement received on the owner's active posts, and notifications in one read-only repeatable-read transaction.

It strictly rebuilds workout snapshots and excludes internal identifiers, revisions, idempotency and dedupe material, managed-media metadata, incoming block identity, received comment bodies, reaction actor lists, moderation, anti-abuse, provider, and operational records. Other accounts are represented only by current Social username/display name when their account is active; missing or soft-deleted counterparties are represented as `null`.

All registered `candidate_export` surfaces now have separately implemented owner-scoped source projections. They remain disconnected from preparation invocation, route activation, multi-surface assembly, archive generation, secure delivery, and mobile UI.

## Cross-repository roadmap

The canonical implementation plan previously estimated approximately:

- completed: 89%;
- remaining: 11%.

Active packages remain:

1. P9-B3 provider/environment retention evidence — blocked on exact operational inputs and evidence.
2. P9-C consent and analytics prerequisites — all collection remains disabled.
3. P9-D privacy-facing controls and policy evidence — all registered candidate source projections now exist, while assembly and delivery remain incomplete.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

After backend PR #171 merges, synchronize the mobile implementation plan, current status, and handoff from six to seven implemented projections.

## Next safe P9-D boundary

There is no remaining raw `candidate_export` surface in the current registry.

The next backend source slice must be a separately reviewed deterministic multi-surface assembly design. It must define:

- one-snapshot or explicitly documented cross-surface consistency semantics;
- deterministic surface and record ordering;
- maximum total export size and failure behavior;
- audit and idempotency state that does not persist export contents or credentials;
- duplicate-request and committed-response-loss behavior;
- clear separation from archive generation, delivery providers, route activation, and mobile UI.

`managed_media_metadata`, `sync_conflict_and_recovery_metadata`, and `provider_and_operational_copies` remain notice-only or mixed-policy surfaces. They are not authorized as raw projections merely because all candidate surfaces are implemented.

## Disabled or authorization-gated

The following remain disabled, absent from default production composition, or require direct authorization:

- provider-backed production activation;
- analytics, crash collection, performance telemetry, attribution, and advertising tracking;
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

Focused PostgreSQL evidence must additionally cover owner isolation, deleted owners and counterparties, actual source-bound overflow, malformed snapshots, internal-field exclusion, relationship and post integrity, and repeatable-read snapshot consistency.
