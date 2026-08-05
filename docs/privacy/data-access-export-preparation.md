# Data access export preparation boundary

Status: P9-D provider-neutral source preparation.

The executable source contract is:

- `src/privacy/data-access-export-preparation.ts`;
- `tests/data-access-export-preparation.test.ts`.

This boundary prepares future authenticated data-access exports without generating an archive or selecting a delivery provider.

A separate durable PostgreSQL attempt limiter now exists in source, but it is not injected by the default production composition and no deployed route activation is authorized by this work.

Separate ownership-safe allowlisted projections now exist for `profile_and_account_metadata`, `progress_measurements_and_weight`, `limitations_recovery_and_safety_context` and `nutrition_and_meal_data`, but the preparation service does not invoke them and no multi-surface assembly path exists.

It does not make a legal determination about access rights, response deadlines, required export scope or regional applicability.

## Current source result

Every valid request remains `blocked`.

The source now provides:

- a strict versioned `json_v1` request shape;
- a closed set of selectable export surfaces;
- exact mapping from every inventoried PostgreSQL table to one export policy;
- explicit `candidate_export`, `notice_only`, `excluded_secret` and `not_account_scoped` dispositions;
- same-invocation current-password re-verification through an injected verifier;
- no reusable authorization token or persisted password proof;
- a separately implemented durable multi-instance attempt limiter for optional route composition;
- separately implemented ownership-safe, repeatable-read projections for profile/account, progress, health/recovery and nutrition data;
- bounded internal issue codes for unresolved implementation and policy work.

The preparation service itself does not provide:

- orchestration of the implemented projections;
- repositories or field projections for the remaining export surfaces;
- multi-surface deterministic assembly;
- export job persistence;
- audit or idempotency records;
- downloadable files;
- email, object-storage or other delivery;
- expiry or revocation of delivered material;
- mobile-local data transformation;
- public privacy copy.

The optional route, durable limiter and implemented projections remain separate injectable/source boundaries. Default `createApp()` does not compose them, so no production endpoint is enabled.

## Request contract

The structural request contains exactly:

- `schemaVersion: 1`;
- `format: json_v1`;
- a non-empty duplicate-free array of registered `surfaceIds`.

Unknown keys, versions, formats, surfaces, duplicates and empty requests fail closed before password verification.

The password and authenticated user identity are separate service inputs. They are never returned in the preparation result.

## Identity re-verification

A future route must authenticate the session first and derive the user identity from that session.

The preparation service then requires the current password in the same invocation.

The verifier receives only:

- authenticated `userId`;
- current password supplied for this request.

The result exposes only:

- whether re-verification succeeded;
- bounded rejection status when it failed or was unavailable.

The preparation result explicitly sets `reusableAuthorization: false`.

The source does not create:

- a bearer token;
- a signed export capability;
- a reusable password-verification receipt;
- a database record containing the password;
- an authentication bypass for later assembly or delivery.

A future implementation must rerun or atomically couple re-verification with the authorized export request according to the reviewed lifecycle design.

## Table mapping

Every table in `BACKEND_DATA_INVENTORY` is covered exactly once.

### Candidate export

Candidate tables include bounded user-facing data from:

- account/profile metadata;
- fitness profile inputs;
- weight and typed measurements;
- limitations and recovery check-ins;
- workouts, sets, templates, programs and custom exercises;
- nutrition diary, targets, meal templates and account-scoped library items;
- structured Coach reviews, proposals and run history;
- user-owned Social profile, relationship and authored activity records.

`candidate_export` means only that a reviewed field-level adapter may later include user-facing values. It does not authorize direct `SELECT *`, raw row serialization or release of internal identifiers.

### Implemented profile/account projection

The separate `profile_and_account_metadata` source projection now covers allowlisted values from:

- the authenticated owner's active `users` row;
- the authenticated owner's active `devices` rows;
- the authenticated owner's active `fitness_profiles` row.

It uses explicit column projections, deterministic device ordering, a fail-closed maximum of 50 active devices and one PostgreSQL read-only repeatable-read transaction.

It excludes IDs, password hashes, session/token data, revisions, sync ownership metadata, device `lastSeenAt`, deleted rows and other users' records.

This projection is not invoked by export preparation or the optional route. It does not make the surface exportable and does not remove the global assembly blocker.

Evidence: `docs/privacy/data-access-export-profile-projection.md`.

### Implemented progress projection

The separate `progress_measurements_and_weight` source projection covers allowlisted values from:

- the authenticated owner's active `weight_history` rows;
- the authenticated owner's active `body_measurements` rows.

It uses explicit column projections, deterministic ordering, fail-closed source bounds of 500 active rows per table and one PostgreSQL read-only repeatable-read transaction.

It excludes IDs, password/session data, revisions, sync ownership metadata, deleted rows and other users' records.

This projection is also not invoked by export preparation or the optional route. It is not assembled with the profile/account projection and does not remove the global assembly blocker.

Evidence: `docs/privacy/data-access-export-progress-projection.md`.

### Implemented health and recovery projection

The separate `limitations_recovery_and_safety_context` source projection covers allowlisted values from:

- the authenticated owner's active `user_limitations` rows;
- the authenticated owner's active `recovery_check_ins` rows.

It uses explicit column projections, deterministic ordering, fail-closed source bounds of 250 active limitations and 500 active recovery check-ins and one PostgreSQL read-only repeatable-read transaction.

It excludes IDs, password/session data, revisions, sync ownership metadata, tombstones and other users' records. It preserves only user-facing limitation classifications, dates, movement patterns, recovery scores and notes without inferring diagnoses or recommendations.

This projection is not invoked by export preparation or the optional route. It is not assembled with the other projections and does not remove the global assembly blocker.

Evidence: `docs/privacy/data-access-export-health-projection.md`.

### Implemented nutrition projection

The separate `nutrition_and_meal_data` source projection covers allowlisted values from:

- the authenticated owner's active `food_entries` rows;
- the authenticated owner's active `meal_templates` rows;
- the authenticated owner's active `nutrition_targets` rows;
- the authenticated owner's active `nutrition_library_items` rows.

It uses explicit column projections, strict versioned parsers for JSON-backed records, deterministic ordering, fail-closed per-table source bounds and one PostgreSQL read-only repeatable-read transaction.

Raw `entryData`, `templateData` and saved-library `snapshot` objects are never serialized directly. Internal IDs, ownership/device metadata, revisions, tombstones, catalog/library identifiers, external provider identifiers, attribution objects and provider URLs are excluded before serialization. Malformed or inconsistent JSON fails closed rather than being skipped.

This projection is not invoked by export preparation or the optional route. It is not assembled with the other projections and does not remove the global assembly blocker.

Evidence: `docs/privacy/data-access-export-nutrition-projection.md`.

### Notice only

Notice-only tables include:

- synchronization operations and conflicts;
- data-access export attempt-control state;
- Social anti-abuse state;
- moderation and restriction records;
- managed-media assets, cleanup operations, reviews, appeals, evidence exports and legal holds.

These tables contain mixed-policy, security, third-party or internal lifecycle fields. A future response may need a bounded human-readable explanation or a reviewed subset, not raw records.

The export-attempt limiter policy explicitly excludes anti-abuse state, internal rate-limit keys and account ownership identifiers from raw export output.

### Excluded secrets

The following tables are not selectable export sources:

- sessions;
- password-reset tokens;
- account-deletion receipts.

Forbidden classes include:

- refresh-token hashes;
- password-reset token hashes;
- deletion status-secret hashes;
- session and device security identities;
- security-control material;
- internal blocker state.

The `users` candidate policy also excludes the password hash and internal primary-key state.

### Not account scoped

Shared exercise catalogs, food catalogs and provider cache records are classified as `not_account_scoped`.

They are not user export records merely because an account used search or lookup functionality. Provider/cache disclosure remains part of policy and operational notices.

## Field minimization

Every table policy includes forbidden data classes. These exclusions are requirements for every projection, not proof that all projections already exist.

The profile/account, progress, health/recovery and nutrition projections implement explicit allowlists before serialization. Remaining surfaces must follow the same pattern.

High-risk exclusions include:

- password and token hashes;
- full idempotency keys;
- raw sync payloads and internal revisions;
- ownership and device identifiers;
- privacy-request anti-abuse control state;
- private object-storage keys;
- moderation/provider payloads;
- hidden model reasoning;
- internal snapshot hashes;
- reviewer and legal-hold authorization material;
- other users' private fields.

Removing a value after raw serialization is not an accepted minimization design.

## Failure semantics

Malformed requests return `request_invalid` without invoking the password verifier.

Incorrect passwords return `identity_reverification_failed`.

Verifier/database unavailability returns `identity_reverification_unavailable` without exposing infrastructure details.

A successfully re-verified request still returns `blocked` with unresolved issue codes, including:

- complete multi-surface assembly adapters not implemented;
- audit record not implemented;
- rate-limit integration not implemented in an approved route composition;
- secure delivery not implemented;
- mobile companion export not implemented;
- mixed-policy projection review when required;
- provider disposition evidence when required.

The durable limiter and four allowlisted projections reduce source-design blockers but do not activate the route or authorize assembly and delivery.

## Required future backend work

Before a backend export route can be considered complete:

1. Approve authenticated route composition, stable error codes and regional behavior.
2. Bind session authentication and current-password verification to the same request lifecycle.
3. Explicitly inject the durable per-account limiter in a separately reviewed deployed composition and validate its operational cleanup/monitoring.
4. Implement ownership-safe repositories and field allowlists for the remaining selected surfaces.
5. Define multi-surface deterministic assembly, ordering, pagination/snapshot semantics and maximum export size.
6. Exclude secrets before serialization for every surface.
7. Define idempotency, duplicate requests and committed-response-loss behavior.
8. Persist privacy-safe audit state without export contents or credentials.
9. Decide synchronous response versus secure expiring/revocable delivery.
10. Add provider/environment lifecycle evidence where external delivery is selected.
11. Define cleanup of generated artifacts and failed jobs.
12. Add PostgreSQL integration tests for cross-user isolation and malformed data across every selected surface.

## Required mobile and review work

Backend source alone cannot complete the user-facing control.

Remaining work includes:

- mobile-local data transformation where required;
- explicit user confirmation and progress/status presentation;
- EN/RU localization;
- accessibility review;
- retry and unavailable-state copy;
- reviewed privacy disclosure and exceptional-retention wording;
- policy/legal review for actual scope and regional behavior;
- real-device and deployed-backend validation after authorization.

## Authorization boundaries

This source slice does not authorize:

- route activation in production or staging;
- deployment or migration outside CI;
- production or staging data access;
- provider selection or credentials;
- object-storage/email delivery;
- worker scheduling;
- production export generation;
- legal-hold or moderation-record mutation;
- native build or OTA/EAS publication;
- public policy publication.

Those remain separate direct-authorization and review actions.
