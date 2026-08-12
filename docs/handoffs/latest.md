# Latest Handoff

Updated: 2026-08-12

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Latest backend runtime/CI merge before the active S9-E package: `dd3764a751f76a2ed2fa8566c5b839c442329b3a` from PR #215 `Route routine backend CI to Hermes`.
- Subsequent docs-only source-of-truth merges #223 (`8c404de0e0007ab23f44d62616b114aff7db5d12`) and #224 (`32998d5601306fdd52f9653ac07d9229e8e47157`) do not alter runtime/CI behavior. Read exact current `main` from Git rather than treating a docs checkpoint SHA as permanent.
- PR #215 exact validated head: `2718ca74ad2b2131573e4c7c655be31149af5695`.
- Exact-head validation passed before merge: Backend CI #1614 / run `31571974048`, Backend PostgreSQL CI #221 / run `31571974074`, Account Deletion Receipt CI #303 / run `31571974080`.
- Routine backend validation is permanently routed to the existing repo-scoped `hermes-backend-ci-01` through `[self-hosted, linux, x64, hermes-backend-ci]`.
- Issue #217 is closed. The prior blocker was the erroneous mobile-only `hermes-mobile-ci` label, not missing backend runner registration.
- PR #222 active-training-program fitness-profile authority is merged as `e199c6e537264b16976e489a03d754ee72c6f4a0` and its PostgreSQL contract remains in the permanent suite.
- The coordinated mobile active-program implementation is merged and mobile issue #618 is closed.
- Backend PR #226 is the active reviewed S9-E bounded Story Reactions package and must merge only after all required workflows pass on its exact final head.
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

## Story reactions backend result — S9-E

Backend PR #226 implements the server half of the reviewed `docs/architecture/story-reactions-contract.md` from the mobile repository.

- Dedicated `social_story_reactions` authority; S9-D `social_story_likes` remains separate.
- Fixed wire values: `love`, `fire`, `strong`, `clap`.
- One row per viewer/Story with idempotent set, replace, and clear behavior.
- Separate viewer state and owner-only aggregate subresources; aggregates expose counts only.
- Existing Story access, privacy, block, restriction, expiry, and self-reaction boundaries are reused.
- Reactions create no notifications and do not enter the base Story DTO, ranking, analytics, or private revisioned sync.
- Block handling, Story deletion/expiry, and account cascade remove reactions.
- Requester data export includes only the requester's own readable reaction type/timestamps and never target Story/owner/reactor-list identities.
- Migration `0047` and permanent PostgreSQL coverage prove schema, lifecycle/privacy, Like coexistence, and export behavior.

After #226 is exact-head green and merged, the next coordinated source step is mobile S9-E: strict contracts/parsers/API, four accessible reaction choices for non-owner viewers, owner aggregate counts, EN/RU copy, responsive/safe-area-compatible UI, regression tests, exact-head Mobile CI, then merge. Do not place reaction state in private `AppState` synchronization.

## Current source boundary

S9-E is the only currently coordinated reviewed Stories source package. Backend #226 is its server half; mobile integration follows only after backend authority is merged.

After coordinated S9-E source completion, additional source work again requires either:

1. a reviewed product/architecture contract; or
2. a demonstrated bounded regression.

The remaining roadmap outside S9-E is gated or deferred rather than an implicit next code phase.

### Stories

Stories through S9-D remain source/CI-complete, with S9-E bounded Story Reactions now explicitly reviewed and in coordinated implementation. Physical-device, deployed storage/CDN/moderation/provider/migration, privacy/legal/accessibility, and release evidence remains separately authorization-gated. Richer future Stories capabilities beyond S9-E require separate prioritization and reviewed contracts.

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
