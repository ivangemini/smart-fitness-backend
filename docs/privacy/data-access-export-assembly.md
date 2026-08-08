# Data-access export multi-surface assembly

Updated: 2026-08-08

## Scope

This document records the source-only P9-D multi-surface assembly boundary for the seven complete `candidate_export` projections.

It does not activate the optional data-access route, persist export audit records, generate archives, deliver files, query providers, run migrations, deploy backend code, or access production data.

## Assembly contract

`src/privacy/data-access-export-assembly.ts` defines schema version 1 of the internal `json_v1` assembly contract.

The complete candidate surface set is:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

The set is guarded against the executable export table-policy registry in tests.

## Deterministic dispatch

Assembly receives an authenticated owner identifier, selected surface IDs, and injected projection loaders.

Before any loader executes, the assembler:

- rejects an empty or duplicate selection;
- rejects a blank owner identifier;
- rejects every surface that is not one of the seven complete candidate projections;
- therefore rejects `managed_media_metadata`, `sync_conflict_and_recovery_metadata`, and `provider_and_operational_copies` rather than treating notice-only surfaces as exportable data;
- verifies that every selected candidate surface has an injected loader.

Selected surfaces are emitted in the canonical assembly order above, independent of request order. Unselected loaders are never invoked.

## Projection contract checks

Each loader is typed to its versioned projection DTO. Runtime assembly still verifies both:

- the returned `surfaceId` exactly matches the dispatched surface;
- the returned projection `schemaVersion` exactly matches the registered source contract.

A mismatch fails closed.

The assembly envelope contains only:

- assembly schema version;
- `json_v1` format;
- canonical selected surface IDs;
- the complete selected projection payloads.

It does not contain user IDs, passwords, reusable authorization proofs, internal repository errors, provider details, delivery metadata, archive metadata, or generated secrets.

## All-or-nothing output semantics

Loader availability is preflighted before projection execution.

If any selected loader throws, is unavailable, or returns the wrong contract, assembly returns one bounded blocked result and no partial projection payload.

The source-only assembler does not claim a cross-surface database transaction or a single database snapshot across the independently implemented projection repositories. Cross-surface snapshot/pagination semantics remain a separate reviewed concern before any delivery path is enabled.

## Preparation boundary

The existing preparation flow remains fail closed.

Its standing blocker is now `assembly_not_integrated`: the assembler exists, but `prepareDataAccessExport` and the optional `/v1/privacy/data-access/export/prepare` route do not invoke it.

Unchanged blockers still include:

- export audit persistence;
- mobile companion export integration;
- durable limiter composition into an approved deployed route;
- secure delivery;
- policy/provider blockers for notice-only surfaces.

## Evidence

`tests/data-access-export-assembly.test.ts` covers:

- exact candidate-registry alignment;
- deterministic canonical ordering;
- selected-only dispatch and trimmed owner input;
- notice-only rejection before loader execution;
- loader-availability preflight;
- loader failure with no partial output;
- projection contract mismatch;
- empty, duplicate, and blank-owner rejection;
- absence of owner identifiers and internal thrown error text from assembly results.

The existing preparation tests guard the renamed `assembly_not_integrated` blocker.

## Explicit non-goals

This slice does not implement or authorize:

- route activation or default composition;
- export audit records or idempotency storage;
- committed-response-loss retry semantics;
- a cross-surface PostgreSQL snapshot;
- pagination or continuation tokens;
- archive generation;
- object storage;
- expiring/revocable delivery;
- managed-media notice or binary export;
- mobile export UI;
- provider activation;
- deployment, production migration execution, or production data access.

Those remain separate P9-D/P9-B3 packages and authorization boundaries.
