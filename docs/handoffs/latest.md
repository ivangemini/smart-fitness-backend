# Latest Handoff

Updated: 2026-08-08

## Checkpoint

P9-D data-access export continuation baseline:

- backend `main` before this slice: `7546a38509534c33ff5d322bc0247bc5a97e0f09` (PR #193, durable audit/idempotency persistence);
- mobile `main`: `76ad9166eb8f9a58df17a551b5b76db8f5a9cc29` (PR #457, roadmap sync);
- PR #192 established canonical request fingerprints, account-scoped idempotency-key hashing, replay/conflict semantics and bounded secret-free audit metadata;
- PR #193 added durable owner-bound `data_access_export_requests` persistence and migration `0038`;
- PR #194 integrates the explicitly composed preparation route with that durable audit identity while preserving fail-closed export availability.

The authoritative GitHub commit history must be used after the account transfer; numeric-repository REST redirects can return stale/non-authoritative snapshots and must not override normal repository reads.

## Candidate projection and assembly state

Seven ownership-safe candidate projections are complete:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

`src/privacy/data-access-export-assembly.ts` is the deterministic source-only assembly boundary. It canonicalizes selected candidate surfaces, preflights every selected loader, validates returned surface/schema contracts and returns no partial payload on failure.

Received Social notifications remain excluded. Managed media and sync/operational metadata remain notice-only.

## Durable audit/idempotency state

`data-access-export-audit.ts`, `data_access_export_requests` and `DataAccessExportRequestRepository` provide:

- canonical request fingerprints;
- optional strict bounded idempotency keys;
- raw-key exclusion and account-scoped SHA-256 key identity;
- committed-response-loss replay;
- deterministic same-key/different-request conflict;
- independent unkeyed requests;
- owner-scoped lookup and concurrency-safe persistence;
- account-deletion cascade;
- bounded secret-free metadata only.

Migration `0038_data_access_export_requests.sql` exists in source. No production migration has been executed.

## Preparation/audit integration

PR #194 changes only the explicitly composed preparation route and source readiness contracts.

Guard order:

1. authenticated session;
2. strict versioned body validation;
3. optional `Idempotency-Key` validation;
4. configured export-attempt guard;
5. fresh current-password re-verification;
6. bounded audit metadata construction;
7. durable create/replay/conflict handling;
8. final fail-closed response.

No audit write occurs before successful re-verification.

After re-verification:

- new/replayed identity still yields `409 DATA_EXPORT_NOT_AVAILABLE`;
- same keyed identity with a changed request yields `409 DATA_EXPORT_IDEMPOTENCY_CONFLICT`;
- audit persistence failure yields `503 DATA_EXPORT_AUDIT_UNAVAILABLE`.

Responses do not expose owner IDs, request references, fingerprints, idempotency-key hashes, raw keys, passwords, reusable authorization or repository errors.

`audit_record_not_implemented` is retired from preparation blockers because the runtime preparation path now reaches durable audit persistence. This does not activate assembly or delivery.

## Route/product state

Still fail closed:

- default `createApp()` does not compose the optional data-access route;
- projection assembly is not invoked from `/prepare`;
- no cross-surface PostgreSQL snapshot contract is claimed;
- no maximum assembled-size or pagination execution policy has been integrated;
- no archive generator exists;
- no secure delivery path exists;
- no mobile export UI exists;
- no deployment or production migration is performed by this slice.

## Current continuation boundary

After PR #194 is exact-head green and merged, continue P9-D with **bounded assembly execution semantics** without activating delivery.

Recommended next package:

1. introduce a pure execution coordinator around the existing seven-surface assembler;
2. accept only an already canonical, audited candidate-export request boundary;
3. define a strict maximum serialized `json_v1` assembled size and deterministic oversize failure;
4. preserve all-or-nothing semantics: no partial payload on unavailable loader, contract mismatch, thrown loader or oversize result;
5. return bounded execution status/errors without owner IDs, repository errors or projection fragments on failure;
6. keep the coordinator disconnected from default/public route composition unless a later reviewed slice explicitly wires it;
7. do not generate archives, create object-storage records, mint download credentials or claim one cross-surface PostgreSQL snapshot.

Snapshot/pagination semantics remain separately reviewable unless they can be proven without broad repository rewrites. Archive generation and secure delivery remain later independent packages.

After that source execution package, synchronize the mobile canonical roadmap/status/handoff so it no longer stops at PR #191.

Keep P9-B3 exact provider/environment retention evidence blocked until real evidence exists. Keep P9-C collection paths disabled.

## Validation required on final head

For PR #194:

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- exact-head Backend CI success.

No schema/migration change is introduced by PR #194, so production migration execution is neither required nor authorized.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, default/public route activation, archive generation, secure delivery, managed-media binary implementation, provider activation, worker scheduling, destructive cleanup, credential/DNS changes, OTA/EAS publication, native release actions or production activation without direct authorization.
