# Progress measurements and weight export projection

Status: P9-D source-only ownership and minimization boundary. Not connected to an API route or delivery path.

## Scope

The executable source is:

- `src/repositories/data-access-export-progress-repository.ts`;
- `src/privacy/data-access-export-progress-projection.ts`;
- `tests/data-access-export-progress-projection.test.ts`.

This slice defines one backend-authoritative projection for the registered `progress_measurements_and_weight` surface. It does not make the surface exportable and does not change the disabled-by-default route composition.

## Authoritative sources

The projection reads only:

- the authenticated owner's active `weight_history` rows;
- the authenticated owner's active `body_measurements` rows.

The repository first verifies that the owner account exists and is not soft-deleted. Ownership is supplied as a trusted repository argument and applied to both record queries. No user ID, account ID or owner ID is accepted from an export request payload.

Soft-deleted records are excluded. A missing or soft-deleted owner returns no projection even if orphan-like synthetic rows are present in test fixtures.

## Explicit field allowlist

The repository uses explicit Drizzle column projections rather than `select *`.

The versioned output contains only:

- weight measurement timestamp, value, unit, user-visible source, notes and record timestamp;
- body-measurement timestamp, type, body part, value, unit, notes and record timestamp.

It does not expose:

- user, weight-record or measurement-record IDs;
- password hashes, sessions or token material;
- revisions, device sync IDs or `updatedBy` ownership metadata;
- deleted timestamps;
- other users' rows;
- raw database rows or table names.

Timestamps are serialized deterministically as ISO strings.

## Ordering and bounds

Weight records are ordered by measurement timestamp, creation timestamp, value, unit and source.

Body measurements are ordered by measurement timestamp, creation timestamp, measurement type, body part, value and unit.

The source maximum is:

- 500 active weight records;
- 500 active body-measurement records.

Each query reads at most its maximum plus one and fails closed if the bound is exceeded. It does not silently truncate an account export.

These are source safety limits, not approved public product or legal-policy limits. Changing them requires review and updated evidence.

## Snapshot semantics

Owner verification plus both progress-table reads run in one PostgreSQL read-only repeatable-read transaction.

This prevents a concurrent record committed after owner verification from producing a mixed projection across weight and body measurements. The focused PostgreSQL test blocks the weight read, commits a concurrent body-measurement insert and proves that the first projection remains on the original snapshot while the next projection sees the new row.

The projection has no export request ID, persisted audit record or committed-response-loss replay. Those remain separate P9-D work.

## Evidence

Disposable PostgreSQL tests prove:

- cross-user isolation for weight and body-measurement data;
- rejection of missing or deleted owners;
- exclusion of soft-deleted progress rows;
- exact allowlisted output with no IDs, hashes, revisions or sync ownership fields;
- deterministic ordering;
- fail-closed behavior above either record bound;
- repeatable-read consistency across a concurrent commit.

These tests use synthetic disposable data. They do not access production data or prove deployed behavior.

## Explicit non-activation

This slice does not:

- inject the durable attempt limiter into default `createApp()`;
- register or enable the export route;
- connect this projection to export preparation;
- assemble it with the profile/account projection;
- implement the remaining export surfaces;
- create export request, audit or idempotency records;
- generate JSON archives or downloadable files;
- select email, object storage or another delivery provider;
- deploy backend code or run migrations outside CI;
- change mobile UI, localization or accessibility;
- approve legal scope or public policy wording.

The global preparation result remains blocked until all selected surfaces, deterministic assembly, audit/idempotency, delivery, mobile companion data and review requirements are complete.
