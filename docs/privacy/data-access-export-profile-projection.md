# Profile and account metadata export projection

Status: P9-D source-only ownership and minimization boundary. Not connected to an API route or delivery path.

## Scope

The executable source is:

- `src/repositories/data-access-export-profile-repository.ts`;
- `src/privacy/data-access-export-profile-projection.ts`;
- `tests/data-access-export-profile-projection.test.ts`.

This slice defines one backend-authoritative projection for the registered `profile_and_account_metadata` surface. It does not make the surface exportable and does not change the disabled-by-default route composition.

## Authoritative sources

The projection reads only:

- the authenticated owner's active `users` row;
- the authenticated owner's active `devices` rows;
- the authenticated owner's active `fitness_profiles` row.

Ownership is supplied as a trusted repository argument and applied to every owned-table query. No user ID, account ID or owner ID is accepted from an export request payload.

A missing or soft-deleted owner returns no projection. Soft-deleted devices and fitness profiles are excluded.

## Explicit field allowlist

The repository uses explicit Drizzle column projections rather than `select *`.

The versioned output contains only:

- account email, display name, avatar URL and created/updated timestamps;
- device name, platform, app version and registration timestamp;
- user-facing fitness-profile calculation inputs and goals.

It does not expose:

- user, device or fitness-profile IDs;
- password hashes;
- session or token material;
- revisions, device sync IDs or `updatedBy` ownership metadata;
- device `lastSeenAt` security/activity metadata;
- deleted timestamps;
- other users' rows;
- raw database rows or table names.

Dates and timestamps are serialized deterministically as ISO strings. Date-only values use `YYYY-MM-DD`.

## Ordering and bounds

Devices are ordered by:

1. creation timestamp;
2. device name;
3. platform.

The source maximum is 50 active devices for this surface. The repository reads at most 51 rows and fails closed if the maximum is exceeded. It does not silently truncate an account export.

This bound is a source safety limit, not an approved public product or legal-policy limit. Changing it requires review and updated evidence.

## Snapshot semantics

Account, device and fitness-profile reads run in one PostgreSQL read-only repeatable-read transaction.

This prevents a concurrent change committed after the first authoritative read from producing a mixed projection across the three tables. The focused PostgreSQL test blocks the device read, commits a concurrent profile insert and proves that the first projection remains on the original snapshot while the next projection sees the new row.

The projection has no export request ID, persisted audit record or committed-response-loss replay. Those remain separate P9-D work.

## Evidence

Disposable PostgreSQL tests prove:

- cross-user isolation for account, device and fitness-profile data;
- exclusion of deleted account-linked rows;
- exact allowlisted output with no IDs, hashes, revisions or `lastSeenAt`;
- deterministic device ordering;
- fail-closed behavior above the device bound;
- repeatable-read consistency across concurrent commits.

These tests use synthetic disposable data. They do not access production data or prove deployed behavior.

## Explicit non-activation

This slice does not:

- inject the durable attempt limiter into default `createApp()`;
- register or enable the export route;
- connect this projection to export preparation;
- implement the remaining export surfaces;
- create export request, audit or idempotency records;
- generate JSON archives or downloadable files;
- select email, object storage or another delivery provider;
- deploy backend code or run migrations outside CI;
- change mobile UI, localization or accessibility;
- approve legal scope or public policy wording.

The global preparation result remains blocked until all selected surfaces, audit/idempotency, delivery, mobile companion data and review requirements are complete.
