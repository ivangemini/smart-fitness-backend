# Data-access export preparation audit integration

Updated: 2026-08-08

## Scope

This P9-D slice connects the explicitly composed data-access export preparation route to the durable audit/idempotency store introduced by migration `0038`.

It does not enable the route in default `createApp()` composition, invoke projection assembly, generate archives, deliver export files, configure providers, deploy backend code, or execute production migrations.

## Request ordering

For `POST /v1/privacy/data-access/export/prepare`, the guarded ordering is now:

1. require an authenticated session;
2. strictly validate the versioned export body;
3. validate an optional `Idempotency-Key` header;
4. consume the configured export-attempt guard;
5. freshly re-verify the current password in the same invocation;
6. construct bounded audit metadata;
7. persist or replay the owner-scoped audit identity;
8. still return the bounded `409 DATA_EXPORT_NOT_AVAILABLE` response.

No audit row is constructed or persisted before successful password re-verification.

## Idempotency header

`Idempotency-Key` remains optional. When supplied, it uses the existing strict 8–128 printable non-whitespace ASCII contract. Invalid supplied keys are rejected with `400 DATA_EXPORT_IDEMPOTENCY_KEY_INVALID` before consuming an export attempt.

The raw header value is not persisted. Audit metadata contains only the SHA-256 account-scoped key hash defined by the audit contract.

## Durable audit behavior

After successful re-verification, the route calls `recordPreparedDataAccessExport`.

The default route path persists through `DataAccessExportRequestRepository`; tests may inject a persister without changing production behavior.

Outcomes are bounded:

- new audit identity: continue to the final unavailable response;
- same account/key/request fingerprint replay: continue to the same final unavailable response;
- same account/key but different request fingerprint: `409 DATA_EXPORT_IDEMPOTENCY_CONFLICT`;
- persistence/internal audit failure: `503 DATA_EXPORT_AUDIT_UNAVAILABLE`.

Neither the public blocked response nor conflict/error responses expose the internal owner UUID, opaque request reference, request fingerprint, idempotency-key hash, password, raw idempotency key, repository error text, or reusable authorization material.

## Preparation blocker state

`audit_record_not_implemented` is removed from the preparation blocker set because the explicitly composed route now reaches durable audit persistence after fresh re-verification.

Other blockers remain, including:

- `assembly_not_integrated`;
- `rate_limit_not_integrated` at the generic preparation-readiness layer;
- `secure_delivery_not_implemented`;
- `mobile_companion_export_not_implemented`;
- conditional mixed-policy/provider blockers.

The route still consumes a configured attempt guard before password verification; removing the generic rate-limit readiness blocker requires a separate deliberate readiness decision rather than being implied by this audit slice.

## Evidence

`tests/data-access-export-audit-integration.test.ts` is database-independent and covers bounded metadata persistence, replay, conflict, storage failure, chronology failure, and secret exclusion.

`tests/data-access-export-route.test.ts` covers the route ordering and bounded response contract when PostgreSQL integration tests are run: no write before auth/body/header/rate-limit/password gates, replay behavior, deterministic conflict, audit-storage failure, and response secret exclusion.

The durable repository and database constraints remain covered by the prior persistence slice. This integration adds no schema change.

## Still prohibited / not implemented

- default/public route activation;
- projection assembly execution from the route;
- archive creation;
- object-storage delivery;
- expiring/revocable download authorization;
- mobile export UI;
- backend deployment;
- production migration execution;
- provider activation or production data access.
