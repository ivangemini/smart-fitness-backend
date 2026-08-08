# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

At the start of the preparation/audit integration slice:

- backend `main`: `7546a38509534c33ff5d322bc0247bc5a97e0f09` (PR #193);
- mobile `main`: `76ad9166eb8f9a58df17a551b5b76db8f5a9cc29` (PR #457);
- PR #192 defined the export audit/idempotency contract;
- PR #193 added durable owner-bound audit/idempotency persistence and migration `0038`;
- this slice is PR #194, preparation-to-audit integration while preserving fail-closed export availability.

Always re-check both repositories and open pull requests before work. This file is a checkpoint, not a live Git query.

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
- seven complete ownership-safe candidate export projections;
- a deterministic source-only multi-surface assembler for those seven projections;
- versioned export audit/idempotency semantics;
- durable owner-bound `data_access_export_requests` persistence with account-scoped replay/conflict semantics;
- preparation-route integration that writes/replays bounded audit identity only after fresh password re-verification, while still returning `DATA_EXPORT_NOT_AVAILABLE`.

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

The Social source preserves the reviewed ownership/readability boundary and excludes counterpart identity, other-user private fields, managed-media values, notification rows, internal IDs/revisions/idempotency keys, moderation internals and provider/operational metadata.

## Multi-surface assembly boundary

`src/privacy/data-access-export-assembly.ts` provides schema version 1 of the internal `json_v1` assembler.

It:

- accepts only the seven complete candidate-export surface IDs;
- rejects notice-only surfaces before loader execution;
- preflights every selected loader;
- canonicalizes selected surfaces into deterministic registry order;
- invokes only selected loaders;
- validates returned surface/schema contracts;
- returns no partial projection payload if a loader is unavailable, throws, or returns a mismatched contract;
- emits no authenticated owner identifier or repository error text.

The assembler is still not invoked from `/prepare`. Cross-surface snapshot semantics, pagination and maximum assembled-size limits remain separately reviewable before execution/delivery can be enabled.

## Audit and idempotency state

PR #192 established:

- canonical request fingerprints independent of caller surface ordering;
- optional explicit 8–128-character printable non-whitespace ASCII idempotency keys;
- account-scoped SHA-256 idempotency-key hashes rather than raw-key storage;
- committed-response-loss replay;
- deterministic same-key/different-request conflict;
- no implicit indefinite deduplication for unkeyed requests;
- bounded audit metadata with no password, raw idempotency key, reusable authorization proof, projection payload, archive contents, provider payload or delivery credential fields.

PR #193 added `data_access_export_requests` and `DataAccessExportRequestRepository`:

- owner FK with `ON DELETE CASCADE`;
- globally unique opaque request reference;
- account-scoped unique `(user_id, idempotency_key_hash)` identity;
- independent unkeyed requests;
- owner-scoped reads;
- concurrency convergence through PostgreSQL uniqueness plus conflict reread;
- database checks for schema/format/surface/hash/time invariants;
- technical and export-policy inventory classification as notice-only operational metadata.

Migration `0038` exists in source. No production migration has been executed by this work.

## Preparation and route state

PR #194 integrates durable audit persistence into the explicitly composed preparation route.

The guarded order is:

1. authenticated session;
2. strict versioned body validation;
3. optional `Idempotency-Key` validation;
4. configured export-attempt guard;
5. same-invocation current-password re-verification;
6. bounded audit metadata construction;
7. durable create/replay/conflict handling;
8. final fail-closed response.

No audit row is written before successful password re-verification.

Bounded outcomes after re-verification:

- new/replayed audit identity: `409 DATA_EXPORT_NOT_AVAILABLE`;
- same key with a different request fingerprint: `409 DATA_EXPORT_IDEMPOTENCY_CONFLICT`;
- audit persistence failure: `503 DATA_EXPORT_AUDIT_UNAVAILABLE`.

Public responses do not expose internal owner IDs, request references, fingerprints, key hashes, passwords, raw idempotency keys or repository errors.

The `audit_record_not_implemented` preparation blocker is retired. `assembly_not_integrated`, secure-delivery/mobile blockers and the generic readiness controls remain.

## Still not product-available

Unchanged safety boundaries:

- default `createApp()` does not compose the optional data-access route;
- preparation does not invoke the assembler;
- no cross-surface PostgreSQL snapshot contract is claimed;
- assembled-size/pagination execution limits are not yet defined;
- archive generation is not implemented;
- secure expiring/revocable delivery is not implemented;
- mobile export UI is not implemented;
- no backend deployment or production migration is implied by source completion.

## P9-B3 retention evidence

Provider/environment retention evidence remains externally blocked until exact selected environments can prove maximum lifetime, access, expiry/deletion behavior, failure monitoring, account-deletion handling and bounded exceptional-retention behavior.

Do not replace evidence blockers with generic provider documentation or assumptions.

## P9-C analytics and consent

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled.

Existing fail-closed activation, event/property and consent-state contracts remain source controls only. Activation still requires purpose/region policy decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate implementation approval.

## Next safe P9-D boundary

After PR #194 is exact-head green and merged, continue with **bounded assembly execution semantics**, still without route/default activation or delivery.

The next package should define, as a separately reviewable source boundary:

- deterministic invocation of the existing assembler after a canonical prepared/audited request identity;
- a strict maximum assembled serialized size with deterministic oversize failure;
- all-or-nothing result handling and bounded execution errors;
- no archive generation, object storage, download token or delivery path;
- no false claim of one cross-surface PostgreSQL snapshot across independent projection repositories.

Snapshot/pagination semantics remain a separate reviewed concern unless the package can prove them without broad repository rewrites.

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

For PR #194, exact-head authoritative Backend CI must pass:

```bash
npm run lint
npm run format:check
npm run build
npm test
```

This slice has no schema/migration change. Source-level green evidence does not constitute deployment or production verification.
