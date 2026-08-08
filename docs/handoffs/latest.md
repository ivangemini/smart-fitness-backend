# Latest Handoff

Updated: 2026-08-08

## Checkpoint

P9-D data-access export continuation baseline:

- backend `main` before this slice: `788ecf9e98a0e5e3b346ac307f4dc5e0abedf327` (PR #192, audit/idempotency source contract);
- mobile `main`: `76ad9166eb8f9a58df17a551b5b76db8f5a9cc29` (PR #457, roadmap sync);
- PR #192 established canonical request fingerprints, account-scoped idempotency-key hashing, replay/conflict semantics, and bounded secret-free audit metadata;
- this slice adds durable owner-bound persistence for that metadata without activating route execution, assembly, archive generation, or delivery.

The authoritative GitHub commit history must be used after the account transfer; numeric-repository REST redirects can return stale/non-authoritative snapshots and must not override normal repository reads.

## Existing candidate projection and assembly state

The seven complete ownership-safe candidate projections remain:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

`src/privacy/data-access-export-assembly.ts` remains the deterministic source-only assembly boundary. Received Social notifications remain excluded. Managed media and sync/operational metadata remain notice-only.

## Durable audit/idempotency persistence

`data_access_export_requests` and `DataAccessExportRequestRepository` now implement the persistence boundary defined by `data-access-export-audit.ts`.

Stored metadata is limited to:

- internal owner UUID;
- opaque request reference;
- audit/preparation schema versions;
- `json_v1` format;
- canonical selected candidate surfaces;
- request fingerprint;
- optional account-scoped idempotency-key hash;
- identity-reverification and creation timestamps.

Persistence invariants:

- owner FK uses `ON DELETE CASCADE`;
- request references are unique;
- keyed identity is unique by `(user_id, idempotency_key_hash)`;
- unkeyed requests remain independent;
- all repository reads are owner-scoped;
- concurrent keyed retries converge through PostgreSQL uniqueness plus conflict reread;
- same key/fingerprint replays the canonical request reference;
- same key/different fingerprint returns `idempotency_key_reused`;
- database checks constrain schema versions, format, candidate surfaces, SHA-256 identities, and reverification chronology;
- password material, raw idempotency keys, reusable authorization, projection/archive/provider payloads, and delivery credentials have no persistence columns.

Migration evidence: `src/db/migrations/0038_data_access_export_requests.sql`.
Focused design/evidence: `docs/privacy/data-access-export-request-persistence.md` and `tests/data-access-export-request-postgres.test.ts`.

The existing migration integration suite now expects the durable table. The repository migration chain remains apply-twice checked by Backend PostgreSQL CI. No production migration is executed by this slice.

## Preparation and route state

Still fail closed:

- default `createApp()` does not compose the optional data-access route;
- `/v1/privacy/data-access/export/prepare`, when explicitly composed, still returns `DATA_EXPORT_NOT_AVAILABLE` after its current authentication, attempt-limit, request, and password checks;
- preparation does not yet persist `data_access_export_requests` rows;
- preparation does not invoke the assembler;
- there is no archive generator;
- there is no secure delivery path;
- there is no mobile export UI;
- no backend deployment or production migration is performed by this slice.

The standing preparation blocker should remain `audit_record_not_implemented` until the next integration slice wires this repository into preparation. Source-level persistence existing is not the same as runtime preparation integration.

The assembler still does not claim one cross-surface PostgreSQL snapshot across independently implemented projection repositories. Snapshot/pagination and maximum assembled-size semantics remain separately reviewable before delivery.

## Current continuation boundary

After this persistence slice is exact-head green and merged, continue P9-D with **preparation/audit integration while preserving fail-closed export availability**.

Recommended next package:

1. accept an optional bounded `Idempotency-Key` only on the explicitly composed preparation route;
2. create canonical audit metadata only after authentication, request validation, attempt limiting, and fresh password reverification succeed;
3. persist/replay through `DataAccessExportRequestRepository`;
4. expose deterministic validation/conflict behavior without leaking hashes, internal owner IDs, or secrets;
5. keep the final export result `DATA_EXPORT_NOT_AVAILABLE` and do not invoke projection assembly;
6. replace the standing `audit_record_not_implemented` blocker only after durable audit persistence is actually reached by preparation;
7. add route/integration tests for no-write-before-reverification, replay, conflict, owner isolation, and fail-closed response behavior.

Do not combine that integration with archive generation, secure delivery, public/default route activation, mobile export UI, provider activation, deployment, production migration execution, or production data access.

After preparation/audit integration, the next separately reviewed P9-D boundaries are assembly execution semantics, archive generation, and secure delivery. Keep P9-B3 exact provider/environment retention evidence blocked until real evidence exists. Keep P9-C collection paths disabled.

## Validation required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- exact-head Backend CI success;
- exact-head Backend PostgreSQL CI success for schema/migration/repository changes.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route activation, archive generation, secure delivery, managed-media notice/binary implementation, provider activation, worker scheduling, destructive cleanup, credential/DNS changes, OTA/EAS publication, native release actions, or production activation without direct authorization.
