# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

At the start of the bounded assembly-execution slice:

- backend `main`: `a36abb9904de5c2158d9fc49f8a7ea61c048efa8` (PR #194);
- mobile `main`: `76ad9166eb8f9a58df17a551b5b76db8f5a9cc29` (PR #457);
- PR #192 defined export audit/idempotency semantics;
- PR #193 added durable owner-bound export-request persistence and migration `0038`;
- PR #194 integrated the explicitly composed preparation route with durable audit create/replay/conflict handling while preserving `DATA_EXPORT_NOT_AVAILABLE`;
- this slice adds bounded source-only execution around the existing seven-surface assembler.

Always re-check both repositories and open pull requests before work. This file is a checkpoint, not a live Git query.

## Source state

Backend source contains:

- ownership-safe revisioned synchronization for the full current mobile entity set;
- deterministic structured Nutrition, Strength, Safety & Recovery, and Combined Coach flows;
- provider-neutral capability gates and safe disabled defaults;
- account deletion and durable deletion-receipt recovery;
- executable technical, retention, and privacy inventories;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation and optional route composition;
- durable PostgreSQL export-attempt limiting;
- seven complete ownership-safe candidate export projections;
- deterministic multi-surface assembly for those seven projections;
- versioned export audit/idempotency semantics;
- durable owner-bound export-request persistence with account-scoped replay/conflict semantics;
- preparation-route audit persistence after fresh password re-verification;
- bounded audited assembly execution with a hard serialized JSON size ceiling.

No export is product-available by default.

## Candidate export projections

The seven complete candidate surfaces are:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

Received Social notifications remain excluded. Managed media and sync/operational metadata remain notice-only rather than complete candidate projections.

## Assembly and execution boundary

`src/privacy/data-access-export-assembly.ts` provides deterministic schema-version-1 `json_v1` assembly. It rejects notice-only surfaces, preflights loaders, canonicalizes surface order, validates projection contracts, and returns no partial projection payload on loader or contract failure.

`src/privacy/data-access-export-execution.ts` adds a source-only execution coordinator over **audited metadata** rather than an arbitrary public request.

Execution semantics:

- canonical audited surface IDs are passed to the existing assembler;
- hard maximum serialized `json_v1` size is **8 MiB**;
- callers may only lower that limit, never raise it;
- byte accounting uses the exact UTF-8 size of `JSON.stringify(assembly)`;
- invalid size policy fails before loaders run;
- notice-only surfaces fail before loaders run;
- loader/contract failures remain all-or-nothing;
- serialization failure returns `serialization_unavailable` with no assembly;
- oversize output returns `assembly_too_large` with no assembly;
- execution failure wrappers contain no audit owner ID, request reference, fingerprint, idempotency-key identity or repository error text.

This source type boundary does not prove persistence cryptographically. Future runtime wiring must invoke execution only after durable audit create/replay succeeds.

## Audit, persistence and preparation state

The combined PR #192–#194 boundary provides:

- canonical request fingerprints;
- optional strict bounded idempotency keys;
- account-scoped SHA-256 key identity instead of raw-key storage;
- committed-response-loss replay;
- deterministic same-key/different-request conflict;
- independent unkeyed requests;
- `data_access_export_requests` with owner cascade and database constraints;
- owner-scoped concurrency-safe persistence;
- route audit writes only after successful same-invocation current-password re-verification;
- bounded conflict/unavailable responses without internal audit identity leakage.

Migration `0038` exists in source. No production migration has been executed by this work.

The optional preparation route still ends new/replayed requests with `409 DATA_EXPORT_NOT_AVAILABLE`. Default `createApp()` still does not compose the route.

## Still not product-available

Unchanged safety boundaries:

- preparation does **not** invoke the execution coordinator or projection assembler;
- no one-cross-surface PostgreSQL snapshot contract is claimed;
- repository pagination/chunking for very large accounts is not implemented;
- no generated export file/artifact exists yet;
- archive generation is not implemented;
- object storage is not implemented;
- expiring/revocable download authorization is not implemented;
- secure delivery is not implemented;
- mobile export UI is not implemented;
- no backend deployment or production migration is implied by source completion.

If real-data evidence later shows complete account JSON can exceed the hard execution ceiling, pagination/chunking must be explicitly designed rather than bypassing the guard.

## P9-B3 retention evidence

Provider/environment retention evidence remains externally blocked until exact selected environments can prove maximum lifetime, access, expiry/deletion behavior, failure monitoring, account-deletion handling and bounded exceptional-retention behavior.

Do not replace evidence blockers with generic provider documentation or assumptions.

## P9-C analytics and consent

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled.

Existing fail-closed activation, event/property and consent-state contracts remain source controls only. Activation still requires purpose/region policy decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate implementation approval.

## Next safe P9-D boundary

After this bounded execution slice is exact-head green and merged, the next safe package is **source-only export artifact generation**, still disconnected from route/default composition and delivery.

That package should:

- accept only a successfully bounded assembled execution result;
- produce deterministic UTF-8 `application/json` artifact bytes;
- use a non-identifying fixed/controlled filename;
- compute exact byte size and SHA-256 digest for later delivery integrity checks;
- never include audit owner IDs, request references, key hashes or reusable authorization in artifact metadata;
- introduce no object-storage write, bearer/download credential, public route or mobile UI;
- retain the 8 MiB execution ceiling rather than bypassing it during artifact creation.

Secure object storage and expiring/revocable delivery remain a later independently reviewed boundary.

## Operational and physical evidence

Still authorization-gated:

- provider/staging execution;
- backend deployment;
- production migration execution;
- worker scheduling;
- provider lifecycle/deletion proof;
- standalone-runtime and physical-device release validation;
- native build, OTA/EAS publication, rollback execution and store submission.

## Validation boundary

For this execution slice, exact-head authoritative Backend CI must pass:

```bash
npm run lint
npm run format:check
npm run build
npm test
```

This slice has no schema/migration change. Source-level green evidence does not constitute deployment or production verification.
