# Smart Fitness Backend Current Status

Updated: 2026-08-12

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Latest backend runtime/CI merge: `dd3764a751f76a2ed2fa8566c5b839c442329b3a` from PR #215 `Route routine backend CI to Hermes`.
- Subsequent docs-only source-of-truth merges #223 (`8c404de0e0007ab23f44d62616b114aff7db5d12`) and #224 (`32998d5601306fdd52f9653ac07d9229e8e47157`) do not alter runtime/CI behavior. Read exact current `main` from Git rather than treating a self-referential docs SHA as permanent.
- PR #215 exact validated head: `2718ca74ad2b2131573e4c7c655be31149af5695`.
- PR #215 changed only the three routine CI workflows plus `docs/operations/ci-runner-policy.md`; it made no API, schema, migration, runtime, deployment, provider, credential, DNS, or production-data change.
- Backend CI #1614 / run `31571974048`, Backend PostgreSQL CI #221 / run `31571974074`, and Account Deletion Receipt CI #303 / run `31571974080` all passed on that exact head before merge.
- Routine backend validation now targets the existing repo-scoped runner `hermes-backend-ci-01` through `[self-hosted, linux, x64, hermes-backend-ci]`.
- Issue #217 is closed: the runner was already registered and healthy; the blocker was the earlier accidental use of the mobile-only `hermes-mobile-ci` label.
- Repository history, source, migrations and tests override stale prose.

No source or CI completion here authorizes backend deployment, production migration execution, provider/environment activation, credentials, production object operations, cleanup scheduling, route activation, mobile OTA/EAS/native release work, or production activation.

## Active training-program authority

PR #222 is merged and establishes the reviewed backend half of Home active-program selection.

- Backend merge: `e199c6e537264b16976e489a03d754ee72c6f4a0`.
- Exact validated PR head: `fd50fd853660abe428074895be7fb5a72cadbc97`.
- Backend CI #1607 / run `31544793201`, Backend PostgreSQL CI #214 / run `31544793131`, and Account Deletion Receipt CI #296 / run `31544793103` passed before merge.
- `fitness_profiles.active_training_program_id` is nullable UUID owner-private state; `null` means the product default.
- The selector intentionally has no training-program foreign key so offline/out-of-order sync and stale-reference repair remain possible.
- The permanent PostgreSQL suite includes `tests/fitness-profile-active-training-program-postgres.test.ts`; PR #215 preserved and revalidated that gate.
- The raw linkage UUID is not exposed through the owner data-access export surface.

The coordinated mobile implementation is also merged and issue #618 is closed; backend semantics must remain compatible with that reviewed contract.

## CI runner contract

Backend and mobile share the physical Hermes host but use separate repository-scoped GitHub runner registrations and distinct custom labels.

- Backend routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.
- Mobile routine CI: `[self-hosted, linux, x64, hermes-mobile-ci]`.
- Backend runner evidence: `hermes-backend-ci-01`, runner id `21`; historical Backend CI run `31082559233` completed successfully on this runner.
- Do not target backend workflows at the mobile-only label and do not move routine validation back to `ubuntu-latest` merely for convenience.
- Preserve path filters, `concurrency.cancel-in-progress`, merge-push deduplication, workflow allowlisting, and the full authoritative validation inventory.

The canonical detailed runner policy is `docs/operations/ci-runner-policy.md`.

## Source/release boundary

The backend has broad source-complete foundations for authenticated ownership, durable sync, deterministic Coach, Social/Stories, privacy/export infrastructure, and provider-neutral integrations. Source capability is not evidence that environment-dependent features are live.

### Stories

The reviewed Stories source chain through S9-D private Story Like is source/CI-complete. Remaining physical-device, deployed migration/storage/CDN/moderation/provider, privacy/legal/accessibility, and release evidence stays separately authorization-gated. Do not start deferred richer Stories product expansion without a reviewed contract.

### Data-access export

The export source chain remains fail closed by default.

- Private object storage requires explicit provider/environment configuration.
- `DATA_ACCESS_EXPORT_DELIVERY_ENABLED` defaults to `false` and production configuration remains guarded.
- Default server composition does not implicitly activate export preparation/delivery/cleanup runtime.
- No cleanup scheduler is implicitly started.
- Source-complete export persistence/composition does not authorize environment migration execution, credentials, storage object operations, route activation, delivery activation, or production rollout.

### Analytics / telemetry

Product analytics, crash collection, performance telemetry, attribution, advertising tracking, and generic measurement remain disabled until their separate policy, consent, provider, persistence, disclosure, regional, and product gates are explicitly satisfied.

## Remaining roadmap / authorization gates

There is no currently approved autonomous backend source package merely to continue changing code. Continue source work only for a newly reviewed product contract or a demonstrated bounded regression.

Remaining work is gated or deferred:

1. physical/standalone/device and real second-device offline/reconnect evidence;
2. deployed migration/provider/storage/moderation/export/release evidence only when explicitly authorized;
3. future Stories expansion only after separate product/privacy/media prioritization;
4. native health/activity Steps work only after a reviewed provider/dependency/permission contract and explicit runtime authorization;
5. feed ranking/retention only after a separate product contract; preserve chronological Following semantics now;
6. Coach product/material expansion remains deferred until explicitly reprioritized;
7. future demonstrated regressions may receive bounded fixes without reopening a broad migration/refactor phase.

## Safety / activation boundary

Do not perform or claim backend deployment, staging/provider activation, production migration execution, worker scheduling, destructive cleanup, credential changes, DNS changes, production data access, or production activation unless explicitly requested. Do not infer release readiness from CI alone.
