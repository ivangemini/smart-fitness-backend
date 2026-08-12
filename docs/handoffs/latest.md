# Latest Handoff

Updated: 2026-08-12

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Latest backend runtime/CI merge: `dd3764a751f76a2ed2fa8566c5b839c442329b3a` from PR #215 `Route routine backend CI to Hermes`.
- Subsequent docs-only source-of-truth merges #223 (`8c404de0e0007ab23f44d62616b114aff7db5d12`) and #224 (`32998d5601306fdd52f9653ac07d9229e8e47157`) do not alter runtime/CI behavior. Read exact current `main` from Git rather than treating a docs checkpoint SHA as permanent.
- PR #215 exact validated head: `2718ca74ad2b2131573e4c7c655be31149af5695`.
- Exact-head validation passed before merge: Backend CI #1614 / run `31571974048`, Backend PostgreSQL CI #221 / run `31571974074`, Account Deletion Receipt CI #303 / run `31571974080`.
- Routine backend validation is permanently routed to the existing repo-scoped `hermes-backend-ci-01` through `[self-hosted, linux, x64, hermes-backend-ci]`.
- Issue #217 is closed. The prior blocker was the erroneous mobile-only `hermes-mobile-ci` label, not missing backend runner registration.
- PR #222 active-training-program fitness-profile authority is merged as `e199c6e537264b16976e489a03d754ee72c6f4a0` and its PostgreSQL contract remains in the permanent suite.
- The coordinated mobile active-program implementation is merged and mobile issue #618 is closed.
- Git history, code, migrations and tests override stale handoff prose.

No deployment, production migration execution, provider/environment activation, credentials, real production object operations, cleanup scheduling, route activation, OTA/EAS/native release work, or production activation was performed by these packages.

## CI continuation contract

Backend and mobile have separate repository-scoped runner registrations on Hermes.

- Backend: `[self-hosted, linux, x64, hermes-backend-ci]`.
- Mobile: `[self-hosted, linux, x64, hermes-mobile-ci]`.
- Do not substitute one custom label for the other merely because both registrations share the same physical host.
- Do not move routine validation back to GitHub-hosted runners for convenience.
- Preserve full gates, path filters, workflow allowlisting, `concurrency.cancel-in-progress`, and merge-push deduplication.

The canonical backend details are in `docs/operations/ci-runner-policy.md` and the permanent agent rule is in `AGENTS.md`.

## Home active-program backend result

PR #222 provides the backend authority required by the reviewed Home active-program contract:

- nullable owner-private `fitness_profiles.active_training_program_id` UUID state;
- `null` as product-default mode;
- no training-program foreign key, preserving offline/out-of-order sync and stale-reference repair;
- fitness-profile repository/sync parsing and materialization support;
- legacy omission compatibility;
- permanent PostgreSQL coverage through `tests/fitness-profile-active-training-program-postgres.test.ts`;
- privacy/export coverage that does not expose the raw linkage UUID.

Do not reintroduce recency/favorite/order heuristics or treat `training_programs.is_active` as the Home selector.

## Current source boundary

There is no pre-authorized autonomous backend source package remaining solely to keep implementing/refactoring. New source work requires either:

1. a reviewed product/architecture contract; or
2. a demonstrated bounded regression.

The remaining roadmap is gated or deferred rather than an implicit next code phase.

### Stories

Stories through the reviewed S9-D private Like boundary are source/CI-complete. Physical-device, deployed storage/CDN/moderation/provider/migration, privacy/legal/accessibility, and release evidence remains separately authorization-gated. Richer future Stories capabilities require separate prioritization and reviewed contracts.

### Data-access export

The implemented export source chain remains fail closed. Do not choose/configure an environment provider, execute environment migrations, activate preparation/delivery routes, schedule cleanup, access production data, or perform real storage operations without direct authorization.

### Steps / health activity

Do not start native Steps work until a reviewed real health/activity provider, dependency and permission/disclosure contract exists and the required native/physical runtime work is explicitly authorized.

### Feed ranking / Coach expansion

Preserve chronological Following semantics until a ranking/retention contract is reviewed. Coach product/material expansion remains deferred until explicit reprioritization.

## Fail-closed guards to preserve

- provider-backed capabilities remain disabled/unavailable by safe defaults unless explicitly configured;
- export delivery remains disabled by default and production guardrails remain intact;
- analytics/crash/performance/attribution/advertising telemetry remains disabled until its separate consent/provider/policy gates are satisfied;
- migrations are forward-safe source artifacts, not authorization to execute them in production;
- CI/source completion is not physical-device, deployed-provider, native-release, or production evidence.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, activate providers or export runtime, schedule workers, access production data, change credentials/DNS, perform real production object operations, publish OTA/EAS, run native release actions, or activate production without a direct request.
