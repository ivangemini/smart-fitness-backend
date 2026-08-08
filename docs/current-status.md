# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified P9-D baseline

The last merged secure-delivery boundary is backend PR #197 at main SHA `d772ff7be1e7a796dc56268f5c48e40d894e148d`.

The current durable-delivery package (PR #198 / its eventual merged history) extends that boundary with PostgreSQL artifact/grant/cleanup metadata and source-only cleanup processing. Repository history remains authoritative over this handoff text.

No source completion in this package authorizes backend deployment, production migration execution, provider credentials, production object writes/deletion, worker scheduling, HTTP route exposure, OTA/EAS, native builds or production activation.

## P9-D source chain

The backend source boundaries now cover:

1. strict export preparation and fresh current-password re-verification;
2. durable account-scoped preparation-attempt limiting;
3. seven complete ownership-safe candidate projections;
4. deterministic all-or-nothing multi-surface assembly;
5. canonical audit/idempotency identity;
6. durable owner-bound export-request persistence;
7. optional-route audit create/replay/conflict while still unavailable;
8. audited assembly execution with an **8 MiB** hard serialized JSON ceiling;
9. deterministic JSON artifact bytes with exact byte length and SHA-256;
10. private object-storage namespace and integrity-checked storage/read contract;
11. owner-session-bound short-lived grant contract;
12. durable artifact/grant/cleanup metadata plus concurrency-safe cleanup claiming.

No export is product-available by default.

## Candidate export projections

Complete candidate surfaces remain:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

Received Social notifications remain excluded. Managed media, synchronization control state, export-control state and provider/operational metadata remain notice-only rather than recursively entering the user export payload.

## Artifact and private-storage contract

The generated artifact remains:

- media type `application/json`;
- filename `smart-fitness-data-export.json`;
- exact UTF-8 serialized assembly bytes;
- exact byte length;
- lowercase SHA-256 over those exact bytes.

Private export objects use only:

`private/data-access-export/v1/<opaque-artifact-reference>.json`

The object key contains neither owner ID nor export request reference. No public ACL, public object URL or signed public GET URL is introduced.

Availability requires successful private write plus read-back verification of key/media type/content length and SHA-256. Future reads verify integrity again.

## Durable delivery metadata

Migration `0039_data_access_export_delivery_persistence.sql` adds three account-linked tables in source:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

### Artifact lifecycle

Durable artifact states are:

- `pending_storage`;
- `available`;
- `revoked`;
- `failed`;
- `deleted`.

Database constraints enforce:

- delivery schema version 1;
- exact private object-key shape;
- fixed filename/media type;
- artifact size from 1 byte through the 8 MiB execution ceiling;
- lowercase SHA-256;
- state/timestamp consistency;
- artifact expiry after creation and no later than **24 hours**;
- one artifact per durable export request.

Lifecycle mutations use owner scope plus expected `stateVersion` where stale writes would be unsafe.

### Download grants

Persistent grant rows contain only:

- artifact/owner references;
- delivery schema version;
- SHA-256 token hash;
- issue/expiry/revocation timestamps.

There is no raw download-token column. Grant lifetime is database-constrained to greater than zero and no more than **15 minutes**. The application default remains 5 minutes.

Possession of the raw token alone is intentionally insufficient: delivery authorization also requires the matching authenticated owner session.

## Cleanup and response-loss semantics

Every durable artifact gets one cleanup operation. Cleanup state is bounded to:

- `pending`;
- `claimed`;
- `completed`.

Due cleanup selection uses `FOR UPDATE SKIP LOCKED` with:

- deterministic due ordering;
- claim UUID;
- claim-lease expiry;
- bounded attempt count (maximum 100);
- bounded error code;
- replay/recovery semantics.

An unexpired claim cannot be stolen by another worker. An expired claim can be reclaimed and increments the attempt count.

Storage deletion failure returns the operation to retryable pending state and does **not** mark the artifact deleted.

If external deletion succeeds but durable completion fails because the database is temporarily unavailable, the claim is not falsely released as complete. Its lease can later expire and the same idempotent private-object deletion can be retried before durable completion.

The artifact is durably marked `deleted` only after private object storage reports successful deletion. Grant revocation and cleanup completion are then committed atomically with durable artifact deletion.

## Account deletion

The cross-surface account-deletion plan explicitly requires data-access export artifact cleanup before deleting the PostgreSQL user row.

This matters because the database tables cascade with account deletion, while external object bytes do not. The plan therefore prevents a user-row cascade from destroying the metadata needed to locate/retry an external export-object cleanup.

After required external-byte cleanup, request/artifact/grant/cleanup metadata cascade with the account.

## Privacy inventory and export-policy alignment

The backend data inventory includes all five data-access export control tables:

- attempt limits;
- requests;
- artifacts;
- download grants;
- cleanup operations.

Export table-policy coverage is exact. Artifact/grant/cleanup tables are `notice_only` operational/control metadata, not candidate payload tables. Private object keys, integrity hashes, grant-token hashes, cleanup claim tokens, lifecycle internals and account ownership IDs are explicitly excluded.

## Operational retention

`data_access_export_artifacts` remains `activationBlocked: true` even though durable application metadata and source cleanup processing now exist.

Remaining retention/operations blockers are external or activation-gated:

- no selected/approved production private object-storage environment;
- no deployed/scheduled cleanup execution;
- no provider-specific lifecycle/deletion proof;
- no production access/deletion evidence;
- HTTP/runtime export composition remains disabled.

A 24-hour source expiry is not proof that a storage provider removed external bytes.

## Still fail closed / not product-available

This package does **not** add or activate:

- `/prepare` → execution/artifact/storage runtime wiring;
- status HTTP route;
- download/grant HTTP route;
- default `createApp()` export composition;
- selected storage credentials/environment;
- production object writes or deletes;
- a scheduled/deployed cleanup worker;
- mobile export UI;
- production migration execution;
- backend deployment or production activation.

Default preparation behavior remains unavailable/fail-closed until a separately reviewed runtime package composes these existing source layers.

## Validation boundary

The durable-delivery package requires exact-head evidence from:

- Backend CI: lint, formatting, TypeScript build, production configuration validation and full non-DB test suite;
- Backend PostgreSQL CI: apply all migrations, repeat migration application for idempotency, migrated-schema tests, new export persistence/lease/concurrency/cascade evidence and existing Social/Sync PostgreSQL suites;
- Account Deletion Receipt CI because the schema remains part of the destructive-account lifecycle surface.

Migration `0039` exists in source. Passing CI applies it only to disposable CI PostgreSQL. It has **not** been executed against production by this work.

## Other active blockers

### P9-B3

Exact provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

## Next safe P9-D boundary

After the durable persistence/cleanup package is exact-head green and merged, the next source package may compose the existing layers into an authenticated **status/grant/download runtime** while preserving default fail-closed production composition.

That later package should prove at minimum:

- owner-scoped status lookup without leaking object keys or grant hashes;
- `/prepare` execution only after the already-audited/reverified request boundary;
- generation → private storage → durable lifecycle convergence across response loss;
- grant issuance only for a matching available owner artifact;
- authorization before every storage read;
- integrity verification before delivery body return;
- expiry/revocation behavior at exact boundaries;
- account-deletion interlock with export-object cleanup;
- explicit feature/config gate so source composition does not silently enable production.

Provider selection/deployment and production activation remain separate authorization steps even after that source package.
