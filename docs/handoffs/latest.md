# Latest Handoff

Updated: 2026-08-08

## Checkpoint

P9-D data-access export continuation baseline:

- backend `main` before this slice: `203887655ef93c268b06db85ef03dcd4de272228` (PR #191, deterministic seven-surface source assembly);
- mobile `main`: `76ad9166eb8f9a58df17a551b5b76db8f5a9cc29` (PR #457, roadmap sync);
- there were no open backend or mobile pull requests at resumption;
- the authoritative GitHub commit history must be used after the account transfer; numeric-repository REST redirects can return stale/non-authoritative snapshots and must not override `GitHub.search_commits`/normal repo reads.

This slice defines source-only export auditability and idempotency semantics. It does not activate export execution or delivery.

## Existing candidate projection and assembly state

The seven complete ownership-safe candidate projections remain:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

`src/privacy/data-access-export-assembly.ts` remains the deterministic source-only assembly boundary. It canonically orders selected surfaces, preflights loaders, validates projection surface/schema contracts, and returns no partial projection payload on failure.

Received Social notifications remain excluded. Managed media and sync/operational metadata remain notice-only rather than complete candidate projections.

## Auditability and idempotency contract

`src/privacy/data-access-export-audit.ts` defines audit schema version 1.

The contract now provides:

- canonical request fingerprints independent of caller surface ordering;
- optional explicit idempotency keys with strict bounded validation;
- SHA-256 account-scoped storage identities for idempotency keys rather than raw key persistence;
- no implicit indefinite dedupe for requests that do not provide a key;
- committed-response-loss replay semantics: the same account/key/request fingerprint reuses the canonical request reference;
- deterministic same-key/different-request conflict semantics;
- fail-closed owner/key identity mismatch behavior;
- bounded audit metadata with creation and identity-reverification timestamps;
- an explicit `reusableAuthorizationStored: false` invariant;
- no password, raw idempotency key, reusable authorization proof, projection payload, archive contents, provider payload, or bearer/download credential field in the audit metadata contract.

Focused evidence: `docs/privacy/data-access-export-audit-idempotency.md` and `tests/data-access-export-audit.test.ts`.

## Preparation and route state

Do not confuse source contracts with public export availability.

Still fail closed:

- default `createApp()` does not compose the optional data-access route;
- `/v1/privacy/data-access/export/prepare`, when explicitly composed, still returns `DATA_EXPORT_NOT_AVAILABLE` after authentication, request, attempt-limit, and password checks;
- preparation does not invoke the assembler;
- there is no durable export audit-record persistence yet;
- the existing preparation blocker `audit_record_not_implemented` therefore remains accurate for runtime behavior even though the source-level audit/idempotency semantics now exist;
- there is no archive generator;
- there is no secure delivery path;
- there is no mobile export UI;
- no deployment or production migration is performed by this slice.

The assembler still does not claim one cross-surface PostgreSQL snapshot across independently implemented projection repositories. Snapshot/pagination and maximum assembled-size semantics remain separately reviewable before delivery.

## Evidence for this slice

`tests/data-access-export-audit.test.ts` covers:

- canonical request fingerprinting;
- account-scoped raw-key hashing;
- malformed explicit-key rejection;
- successful committed-response-loss replay;
- same-key/different-request conflict;
- cross-owner mismatch fail-closed behavior;
- no implicit dedupe without a key;
- bounded audit metadata and reusable-authorization exclusion;
- invalid owner/reference/timestamp rejection.

No existing route or assembly behavior is changed by this slice.

## Current continuation boundary

After this slice is exact-head green and merged, continue P9-D without activating delivery.

Recommended next package: **durable audit/idempotency persistence**.

That package should:

1. introduce an owner-bound export request/audit persistence model with `ON DELETE CASCADE` to account deletion;
2. store only the bounded metadata defined by `data-access-export-audit.ts`;
3. enforce account-scoped keyed uniqueness and transaction-safe replay/conflict behavior;
4. add repository tests proving every lookup/mutation is owner-scoped and plaintext secrets/raw idempotency keys cannot be persisted through the contract;
5. add schema/migration evidence only through the repository's approved migration workflow;
6. keep `/prepare` fail closed and do not invoke projection assembly in the same persistence PR unless a later handoff explicitly narrows and authorizes that integration.

After durable persistence is proven, the next safe P9-D boundary is preparation/audit integration while preserving `DATA_EXPORT_NOT_AVAILABLE`, followed later by archive generation and secure delivery as separate reviewed packages.

Keep P9-B3 exact provider/environment retention evidence blocked until real evidence exists. Keep P9-C collection paths disabled.

## Validation required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- exact-head Backend CI success.

This source-contract slice has no schema/migration changes and requires no deployment/provider evidence.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route activation, archive generation, secure delivery, managed-media notice/binary implementation, provider activation, worker scheduling, destructive cleanup, credential/DNS changes, OTA/EAS publication, native release actions, or production activation without direct authorization.
