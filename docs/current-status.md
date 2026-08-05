# Smart Fitness Backend Current Status

Updated: 2026-08-05

## Verified repository baseline

Verified during this documentation refresh:

- backend `main`: `947989f8adfe85fa34248fc439b07e210f00d1b4`;
- mobile `main`: `edc457a6de504434ca555f3305535ae0ef01bab8`;
- backend PR #165 merged as `947989f8adfe85fa34248fc439b07e210f00d1b4`;
- no overlapping backend feature PR remained at the final refresh check;
- mobile open pull requests before this documentation PR: none.

Always re-check both repositories and open pull requests before work. This file records a checkpoint, not a live Git query.

## Source state on backend main

Backend `main` contains:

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
- four ownership-safe export projections:
  - `profile_and_account_metadata`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `nutrition_and_meal_data`.

The projections remain separate from preparation, route activation, multi-surface assembly, archive generation, secure delivery, and mobile UI.

## Cross-repository roadmap

The canonical implementation plan currently estimates approximately:

- completed: 89%;
- remaining: 11%.

Active packages:

1. P9-B3 provider/environment retention evidence — blocked on exact operational inputs and evidence.
2. P9-C consent and analytics prerequisites — all collection remains disabled.
3. P9-D privacy-facing controls and policy evidence — source-only export controls and projections are active.
4. Operational and physical evidence — staging, deployment, lifecycle proof, device validation, and release execution remain authorization-gated.

## Known documentation correction

The previous backend `AGENTS.md` and README were stale:

- they described custom-exercise and meal-template synchronization as incomplete;
- they listed only an older subset of synchronized entities;
- they did not reflect the current Combined Coach and P9 privacy/export state.

This refresh corrects those statements and establishes stable context, mutable status, handoff, and architecture-index documents.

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

Required source validation for TypeScript changes:

```bash
npm run build
npm test
npm run lint
npm run format:check
```

Documentation-only changes require verified links, paths, baselines, active PRs, supported entities, and cross-repository claims.

Physical offline/restart, second-device, provider, lifecycle, deployment, and release evidence remain separate.
