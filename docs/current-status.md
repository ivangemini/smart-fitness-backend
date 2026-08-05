# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified before final review of backend PR #169:

- backend `main`: `ccea35967516b168e877e8803a8dd3c7c40c973d`;
- mobile `main`: `b47f1d5ea6ccc8579165810c5efdec23b8329560`;
- backend PR #168 merged the sixth ownership-safe projection, `coach_reviews_proposals_and_run_history`;
- mobile PR #447 synchronized the canonical roadmap, status, and handoff to six implemented projections;
- backend PR #169 was the only open pull request during this continuation review.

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

The lifecycle hardening validates each stage status/timestamp shape, prevents active stages under queued runs, prevents unfinished stages under terminal runs, and rejects stage timestamps outside the parent run window.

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

After this backend hardening merges, continue with the audited Social projection boundary from the exact new backend `main`; no five-to-six roadmap synchronization remains outstanding.

## Remaining candidate export surface

The remaining raw candidate surface is:

- `social_relationships_and_account_activity`.

Social projection work must first separate authored from received activity, self-owned from other-user fields, block/relationship state, notifications, moderation/security records, and mixed-policy data.

`managed_media_metadata`, `sync_conflict_and_recovery_metadata`, and `provider_and_operational_copies` remain notice-only or mixed-policy surfaces rather than raw candidate projections.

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

Focused PostgreSQL evidence must additionally cover owner isolation, deleted owners, source bounds, stage ownership integrity, result-shape failures, parent-child lifecycle integrity, and repeatable-read snapshot consistency.
