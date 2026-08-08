# Latest Handoff

Updated: 2026-08-08

## Checkpoint

P9-D multi-surface data-access assembly continuation baseline:

- backend `main` before this slice: `8f9ef546ec343a45007205077268cd5447ec6cc5`;
- mobile `main`: `0d0901acd76e1435088c9b88bb28bb86a769e8f0`;
- backend PR #190 merged the complete `social_relationships_and_account_activity` source/projection and PostgreSQL evidence;
- immediately after PR #190 there were no open pull requests;
- backend PR #191 adds the deterministic source-only assembler for all seven complete candidate projections.

This file must be refreshed after merge or whenever active blockers, repository baselines, or the next safe action materially changes.

## Current candidate projection set

The seven complete ownership-safe candidate projections are:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

Received Social notifications remain permanently excluded. Managed media and sync/operational metadata remain notice-only rather than complete candidate projections.

## Assembly boundary

`src/privacy/data-access-export-assembly.ts` defines assembly schema version 1.

The assembler:

- receives an authenticated owner identifier, selected surface IDs, and injected projection loaders;
- rejects empty, duplicate, or blank-owner requests;
- rejects notice-only/non-candidate surfaces before loader execution;
- preflights all selected loaders;
- orders selected surfaces canonically rather than preserving caller order;
- invokes only selected loaders;
- verifies the returned projection surface ID and schema version;
- returns a bounded blocked result with no partial projection payload on loader absence, loader failure, or contract mismatch;
- does not serialize the owner identifier or thrown repository error details.

Focused evidence: `docs/privacy/data-access-export-assembly.md`.

## Preparation and route state

Do not confuse source assembly with public export availability.

Still fail closed:

- default `createApp()` does not compose the optional data-access route;
- `/v1/privacy/data-access/export/prepare`, when explicitly composed, still returns `DATA_EXPORT_NOT_AVAILABLE` after its existing authentication, request, attempt-limit, and password checks;
- preparation does not invoke the assembler;
- the preparation issue is now `assembly_not_integrated`, not `assembly_adapters_not_implemented`;
- there is no export audit-record persistence;
- there is no idempotent export request/audit contract;
- there is no committed-response-loss recovery contract;
- there is no archive generator;
- there is no secure delivery path;
- there is no mobile export UI;
- no deployment or production migration is performed by this slice.

The assembler also does not claim one cross-surface PostgreSQL snapshot across the independently implemented projection repositories. Snapshot/pagination and maximum assembled-size semantics remain separately reviewable before delivery.

## Evidence

`tests/data-access-export-assembly.test.ts` covers:

- candidate registry alignment;
- deterministic canonical ordering;
- selected-only dispatch;
- notice-only rejection before execution;
- loader-availability preflight;
- loader failure with no partial output;
- returned projection contract mismatch;
- empty, duplicate, and blank-owner requests;
- owner/internal-error non-disclosure.

`tests/data-access-export-preparation.test.ts` guards the renamed `assembly_not_integrated` standing blocker.

## Current continuation boundary

After PR #191 is exact-head green and merged:

1. Re-check backend/mobile `main` and open pull requests.
2. Synchronize the canonical mobile implementation plan to the seven-projection + source-assembly backend state.
3. Keep P9-B3 exact provider/environment retention evidence blocked until real evidence is available.
4. Keep P9-C collection paths disabled.
5. Continue P9-D with one bounded package rather than activating route/delivery.

Recommended next P9-D package: define **export auditability and idempotency semantics**.

That package should define bounded ownership-safe audit metadata, request identity, deterministic replay/committed-response-loss behavior, retention/deletion interaction, and explicit secret exclusions without generating archives or delivering data.

Do not combine it with route activation, archive generation, secure delivery, mobile UI, deployment, provider activation, production migrations, or production execution.

## Validation required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- exact-head Backend CI success.

No schema or migration change exists in PR #191, so this slice does not require production migration or provider evidence.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route activation, archive generation, secure delivery, managed-media notice/binary implementation, provider activation, worker scheduling, destructive cleanup, credential/DNS changes, OTA/EAS publication, native release actions, or production activation without direct authorization.
