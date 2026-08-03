# Staging Managed-Media Composition Core

## Status

This source slice composes the existing staging safety boundaries into one privacy-safe orchestration core:

1. strict staging plan parsing and exact confirmation;
2. provider/runtime readiness;
3. one synthetic authentication/session lease;
4. one owner-bound managed-media operational adapter;
5. the private-quarantine managed-media lifecycle core;
6. synthetic account and session cleanup;
7. one fixed composed evidence document.

It does not add a CLI, secret-file loader, provider-runtime factory, database connection, HTTP endpoint, real staging call, deployment, worker startup, capability enablement, DNS change, credential change, native build, or production action.

## Confirmation ordering

The generic plan and exact `STAGING:<changeId>:<backendSha>` confirmation are validated before:

- runtime preparation;
- auth lease acquisition;
- synthetic owner derivation;
- adapter creation;
- media fixture execution.

A mismatched confirmation throws before any dependency is invoked. The future CLI must also validate confirmation before reading secret or fixture files.

## Runtime boundary

The injected runtime preparation returns only:

- whether private object storage is ready;
- whether all public provider-backed capabilities are disabled;
- a factory that creates an operational adapter for one synthetic owner UUID.

The composition stops before auth when storage is not ready or a public capability is enabled. Raw configuration, credentials, provider objects, endpoints, buckets, and readiness errors are not copied to evidence.

A later production-shaped staging binding must build this runtime from `createProviderRuntime`, require provider readiness, keep `SOCIAL_MEDIA_UPLOADS_ENABLED=false`, and construct the internal adapter from backend PR #121.

## Synthetic auth lease

The composition uses an injected `withSyntheticSession` lease instead of accepting an arbitrary owner ID. The lease:

- creates or safely recovers one synthetic account;
- yields only its derived synthetic owner UUID to the callback;
- retains email, password, access token, refresh token, device ID, and session ID internally;
- performs account deletion and post-delete session rejection after the callback;
- returns only fixed auth outcome booleans.

The owner UUID is validated again before adapter construction and is never copied to evidence.

The existing PR #119 auth scenario proves the required lifecycle. A later binding slice must expose its callback/lease form without weakening strict response parsing or cleanup.

## Media execution

Inside the auth lease callback, the composition:

1. creates the owner-bound operational adapter;
2. invokes the pre-enablement lifecycle core from PR #120;
3. receives only its privacy-safe evidence;
4. allows the auth lease to perform account/session cleanup after media completion or failure.

The composition does not inspect or retain asset IDs, state versions, signed upload scope, source hashes, object keys, provider rows, or fixture bytes.

## Composed evidence

Evidence contains only:

- schema version;
- explicit staging target;
- change ID;
- exact backend SHA;
- approved API hostname;
- synthetic fixture namespace;
- fixed scenario name;
- start and completion timestamps;
- overall outcome and fixed failure stage;
- runtime prepared/storage-ready/capabilities-disabled booleans;
- auth started/outcome/account-deleted/session-revoked booleans;
- media started/outcome/capabilities-disabled/asset-deleted/replay/cleanup booleans.

Failure stages are limited to:

- `runtime`;
- `auth`;
- `media`.

Evidence excludes email, password, tokens, user/device/session/asset IDs, state versions, idempotency keys, signed URLs or headers, object keys, hashes, provider payloads, fixture paths, media bytes, request/response bodies, configuration values, and raw exception text.

## Failure behavior

- Invalid plan or confirmation throws before dependency access.
- Runtime preparation exceptions become a fixed runtime failure.
- Unready storage or enabled public capability stops before auth.
- Auth lease exceptions become a fixed auth failure.
- An invalid derived owner UUID is contained inside the auth boundary.
- Media failure is preserved after successful auth/account cleanup.
- Auth cleanup failure takes precedence over a successful media result because the synthetic account or session remains unsafe.

The core has no retry loop and does not attempt to recreate runtime, auth, or media dependencies after failure.

## Deterministic validation

Tests inject runtime, auth lease, adapter, media runner, time, fixture, and secrets. They verify:

- exact orchestration order;
- confirmation before dependency access;
- runtime readiness and public-disable gates;
- derived owner binding;
- auth cleanup after media execution;
- runtime, auth, and media failure classification;
- auth cleanup precedence;
- invalid owner containment;
- absence of synthetic email, token, owner UUID, idempotency key, and signed URL from evidence.

CI remains offline and does not read a secret file, fixture file, database, or provider.

## Remaining binding and CLI work

The next bounded slice must provide:

- a callback-form implementation of the secret-safe synthetic auth lease;
- a provider-runtime preparation function using production-shaped staging configuration with public flags disabled;
- configured database, storage, validator, optional delivery, capability verifier, and operational-adapter construction;
- bounded non-repository auth-secret and media-fixture loading after exact confirmation;
- a redacted CLI with create-only evidence output;
- deterministic tests for file bounds, configuration readiness, cleanup ordering, CLI output, and no secret leakage.

Real staging execution remains external and separately authorized after all source contracts are merged.
