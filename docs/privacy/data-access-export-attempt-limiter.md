# Data access export attempt limiter

Status: P9-D provider-neutral source boundary. Not composed by default and not deployed by this change.

## Scope

The source implementation consists of:

- `src/privacy/data-access-export-attempt-limiter.ts`;
- `src/repositories/data-access-export-attempt-limit-repository.ts`;
- `src/schema/data-access-export-attempt-limits.ts`;
- migration `0037_data_access_export_attempt_limits.sql`;
- focused PostgreSQL evidence in `tests/data-access-export-attempt-limiter.test.ts`.

It supplies the durable `consumeAttempt` dependency required by the optional data-access export route. Default `createApp()` composition remains unchanged, so the endpoint is still absent unless a caller explicitly injects the guard.

## Policy

The bounded source policy is account-scoped:

- policy key: `data_access_export_prepare_15m`;
- fixed window: 15 minutes;
- allowed attempts: 5;
- persisted count cap: 6, representing the first denied state.

The authenticated session ID is accepted by the route contract but is intentionally not part of the durable key. Creating or switching sessions cannot reset the same account's budget.

This policy controls preparation attempts, including attempts that later fail current-password verification. Authentication and strict structural request validation still happen before consumption.

## Atomicity and multi-instance behavior

Each account and policy has one compact PostgreSQL row. Consumption uses one `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement.

PostgreSQL serializes conflicting updates on the unique `(user_id, policy_key)` key. Independent backend instances therefore share one authoritative count without process-local state or distributed-cache assumptions.

Within the same fixed window, the statement increments atomically and caps the persisted value at `maxAttempts + 1`. After the fixed window changes, the same row resets to one. The row is deleted automatically when its user is deleted.

Storage failure propagates to the existing route boundary, which returns `503 DATA_EXPORT_RATE_LIMIT_UNAVAILABLE`; there is no permissive fallback.

## Evidence

Disposable PostgreSQL tests prove:

- exactly five concurrent attempts are allowed across two independently composed Fastify/database instances;
- all additional concurrent attempts are rate-limited;
- denied traffic cannot grow the compact row beyond six;
- the same row resets after the fixed window expires;
- unauthenticated requests do not create limiter state;
- production-default composition remains covered separately by the route-boundary tests and still returns `404`.

The allowed test requests intentionally use an incorrect password and therefore return the existing bounded `401 AUTH_INVALID_CREDENTIALS`; this proves the limiter runs before password verification without creating an export.

## Explicit non-activation

This slice does not:

- register the route in default production composition;
- add an environment flag that enables the route;
- deploy or execute the migration outside disposable CI databases;
- query or assemble export data;
- create export audit/idempotency records;
- generate archives or delivery artifacts;
- select email, object storage or another delivery provider;
- change mobile UI, localization or accessibility;
- approve public policy wording or legal conclusions.

Separate review remains required before any deployed route composition. Ownership-safe projections, deterministic snapshot limits, audit/idempotency, committed-response-loss behavior, delivery lifecycle and mobile integration remain blocked work.
