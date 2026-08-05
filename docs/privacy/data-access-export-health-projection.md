# Health limitations and recovery export projection

Status: P9-D provider-neutral source projection. Not composed by export preparation or any route.

## Scope

The source implementation covers the registered `limitations_recovery_and_safety_context` surface through:

- `src/repositories/data-access-export-health-repository.ts`;
- `src/privacy/data-access-export-health-projection.ts`;
- `tests/data-access-export-health-projection.test.ts`.

It reads only the authenticated account owner's active `user_limitations` and `recovery_check_ins` records. It does not activate the optional export route, assemble multiple surfaces, generate an archive or deliver data.

## Ownership and snapshot boundary

The repository accepts one authenticated `userId`. It first verifies that an active owner row exists, then reads both health tables inside the same PostgreSQL read-only repeatable-read transaction.

Every table query includes the owner predicate and excludes tombstoned rows. The same transaction snapshot prevents a response from mixing health state committed at different points while the projection is being read.

Missing or deleted owners return no projection records. Data belonging to another account is never selected.

## Explicit allowlists

The limitation projection may include only:

- kind;
- body region and side;
- severity and status;
- training impact;
- movement patterns;
- onset and resolved dates;
- user notes;
- the user-facing record creation timestamp.

The recovery projection may include only:

- check-in timestamp;
- sleep duration and quality;
- fatigue, soreness, stress, pain interference and readiness scores;
- user notes;
- the user-facing creation timestamp.

Internal IDs, account IDs, device IDs, `updatedBy`, revisions, tombstones and other sync metadata are excluded at query time rather than removed from raw rows after serialization. Password, session and token material is not queried.

## Determinism and bounds

Limitations are ordered by creation time and stable user-facing classification fields. Recovery check-ins are ordered by their recorded and creation timestamps.

The source fails closed instead of silently truncating above:

- 250 active limitation records;
- 500 active recovery check-ins.

These are source safety bounds, not approved product retention periods or legal response limits. Multi-surface maximum size, pagination and delivery semantics remain unresolved.

## Output contract

The pure projection emits schema version `1` and surface ID `limitations_recovery_and_safety_context`.

Date-only limitation values use `YYYY-MM-DD`. Event timestamps use ISO 8601 UTC strings. Numeric values and user-authored notes are preserved without adding inferred diagnoses, risk classifications or recommendations.

The projection does not expose raw PostgreSQL rows or internal ownership state.

## Evidence

Disposable PostgreSQL tests prove:

- owner-scoped reads exclude another user's limitations and recovery check-ins;
- deleted owners and tombstoned records are excluded;
- explicit output contains no IDs, password hashes, revisions or sync ownership fields;
- both source bounds fail closed rather than truncate;
- a concurrent write cannot split the limitation and recovery reads across different snapshots.

## Explicit non-activation

This slice does not:

- invoke the projection from export preparation;
- compose or activate an export route;
- add an audit or idempotency record;
- define multi-surface assembly, pagination or archive size;
- generate or store an archive;
- choose email, object storage or another delivery provider;
- deploy backend code or execute migrations outside disposable CI databases;
- access production or staging user data;
- add mobile UI, localization or accessibility behavior;
- approve public policy wording or legal conclusions.

The broader export lifecycle remains blocked until the remaining projections, assembly, audit/idempotency, secure delivery, product integration, provider evidence and reviewed policy decisions exist.
