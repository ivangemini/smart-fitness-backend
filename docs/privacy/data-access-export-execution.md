# Data-access export bounded assembly execution

Updated: 2026-08-08

## Scope

This P9-D slice adds a source-only execution coordinator around the existing deterministic seven-surface assembler.

The coordinator accepts bounded audit metadata plus projection loaders. It is not connected to the preparation route, default application composition, archive generation, object storage, download authorization, provider activation or mobile UI.

## Audited request boundary

`executeAuditedDataAccessExportAssembly` accepts `DataAccessExportAuditMetadata` rather than an arbitrary public request body.

The audit metadata supplies:

- internal owner ID used only to scope projection loaders;
- canonical selected surfaces;
- versioned request identity;
- the invariant that reusable authorization is not stored.

The execution result never adds the audit request reference, request fingerprint, idempotency-key hash or internal owner ID to its wrapper contract.

This type boundary is not a cryptographic proof of persistence. A later runtime integration must call execution only after durable create/replay succeeds; this slice deliberately does not wire that runtime step.

## Hard serialized-size ceiling

The source hard ceiling is:

- `DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES = 8 MiB`.

The coordinator measures UTF-8 bytes of the exact `JSON.stringify(assembly)` result.

Callers may provide a smaller positive safe-integer `maxSerializedBytes` for stricter internal policy, but cannot raise the execution ceiling above 8 MiB. Invalid limits fail before any projection loader runs.

If the assembled JSON exceeds the active limit, the coordinator returns only:

- `status: blocked`;
- `code: assembly_too_large`.

The oversized assembly is not returned in the blocked result.

The 8 MiB ceiling is a conservative source safety bound, not an archive, transport or product-delivery limit. Delivery-specific limits remain separately reviewable.

## All-or-nothing behavior

Existing assembler failures remain bounded and payload-free:

- invalid request;
- notice-only/non-candidate surface;
- missing projection loader;
- projection loader failure;
- projection contract mismatch.

The execution coordinator adds:

- `serialization_unavailable` when the assembled DTO cannot be serialized safely;
- `assembly_too_large` when serialized output exceeds the bound.

No failure result contains a partial assembly, projection fragment, repository exception text or audit identity.

## Snapshot and pagination boundary

This slice does not claim one cross-surface PostgreSQL snapshot. The seven projection loaders remain independently implemented ownership-safe reads.

It also does not introduce repository pagination or silently truncate projections. If future real-data evidence shows that a complete account export can exceed the execution ceiling, pagination/chunking must be designed explicitly before delivery rather than bypassing the size guard.

## Evidence

`tests/data-access-export-execution.test.ts` covers:

- canonical assembly from audit metadata;
- exact UTF-8 byte accounting;
- no audit owner/reference/key identity in the execution wrapper;
- notice-only surface rejection before loaders run;
- invalid size-policy rejection before loaders run;
- all-or-nothing loader failure;
- deterministic oversize rejection with no returned assembly;
- serialization failure with no returned assembly.

## Still not implemented or activated

- preparation-route invocation of the execution coordinator;
- default/public route activation;
- one cross-surface database snapshot;
- repository pagination/chunking;
- archive creation;
- object storage;
- expiring/revocable download credentials;
- secure delivery;
- mobile export UI;
- backend deployment;
- production migration execution;
- provider activation or production data access.
