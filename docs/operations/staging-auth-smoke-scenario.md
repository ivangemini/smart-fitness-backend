# Staging Auth Smoke Scenario

## Status

This source slice defines a bounded synthetic authentication/session scenario for an explicitly confirmed staging target. It does not authorize deployment, real provider calls, password-reset delivery, media upload, capability enablement, DNS, credentials, native builds, or production execution.

The scenario uses only released backend routes:

1. `POST /v1/auth/register`;
2. `POST /v1/auth/login` only when a prior interrupted run left the same synthetic account;
3. `GET /v1/auth/me`;
4. `POST /v1/auth/refresh`;
5. `GET /v1/auth/me` with the refreshed access token;
6. `DELETE /v1/auth/account`;
7. `GET /v1/auth/me`, which must return `401` after account deletion.

The scenario is implemented in `src/operations/staging-auth-smoke-scenario.ts`. It is an injected source contract, not yet a standalone CLI action. The generic staging runner and its strict disabled-capability check remain separate and must pass before an authorized scenario execution.

## Required inputs

The caller supplies:

- the strict staging smoke plan;
- the exact `STAGING:<changeId>:<backendSha>` confirmation;
- a synthetic email;
- a synthetic password;
- a synthetic device name;
- platform and app version;
- optionally an injected deterministic transport for CI.

The email local part and device name must contain the plan's exact `syntheticFixtureNamespace`. A normal personal email or device name is rejected before any request.

Secret values are not part of the plan or evidence. The current source API accepts them as an in-memory object. A later CLI composition must load them from an authorized non-repository secret boundary without printing command arguments, environment dumps, file paths, or raw validation errors.

## Replay and cleanup

Registration accepts only these controlled outcomes:

- `200`: a new synthetic account was created and the strict auth response is captured in memory;
- `409`: the same deterministic synthetic identity may have survived an interrupted earlier run, so the scenario attempts a normal login with the supplied synthetic password.

A `409` is not treated as success by itself. Login must return a strict valid response for the exact synthetic email. If the existing account belongs to a different password or identity, the scenario fails closed.

After authentication, the scenario:

- validates user, device, and session identity relationships;
- verifies `/v1/auth/me` against the captured user and device;
- refreshes through the released refresh-token route;
- validates that refresh retains the same user and device identity;
- verifies the refreshed access token;
- deletes the synthetic account with the supplied password;
- verifies that the refreshed access token is rejected afterward.

Deletion makes successful execution self-cleaning. If execution stops before deletion, the next run can use the controlled register-conflict/login path and attempt cleanup again.

## Secret lifetime

The following values exist only in local variables during execution:

- email;
- password;
- access token;
- refresh token;
- user ID;
- device ID;
- session ID;
- complete auth and `/me` responses.

They are never copied into evidence, status output, failure categories, or thrown transport-error details. Response bodies are parsed through strict bounded schemas and discarded after the next required value is derived.

The default transport:

- uses HTTPS inherited from the already validated staging plan;
- refuses redirects;
- applies the plan's bounded timeout;
- reads at most 128 KiB of JSON for capture steps;
- performs no automatic retry.

## Evidence

Evidence contains only:

- schema version;
- explicit staging target;
- change ID;
- exact backend SHA;
- approved API hostname;
- synthetic fixture namespace;
- fixed scenario name;
- timestamps;
- overall outcome;
- account-deleted and session-revocation booleans;
- fixed step ID, method, path, status, duration, outcome, and bounded failure category.

Failure categories are limited to:

- `transport`;
- `unexpected_status`;
- `invalid_response`;
- `identity_mismatch`.

Raw exception text, request bodies, response bodies, tokens, email, password, identifiers, provider details, and database details are excluded.

## CI boundary

Deterministic tests use injected transports and synthetic data. They cover:

- new-account success;
- interrupted-run replay through register conflict and login;
- refresh and refreshed-session verification;
- account deletion and revoked-session verification;
- invalid confirmation;
- non-synthetic identity rejection before transport;
- malformed response rejection;
- identity mismatch rejection;
- unexpected status and transport failure redaction;
- absence of all secrets and dynamic identifiers from evidence.

CI does not contact staging, create an account, send email, upload media, or call a provider.

## Remaining authenticated scenario work

This slice does not yet add:

- CLI secret loading and combined evidence composition;
- managed-media upload creation;
- external signed PUT transfer;
- upload completion and asset-state polling;
- worker processing/recovery observation;
- immutable-delivery validation;
- deletion, expiry, and cleanup scenario composition;
- password-reset delivery, token capture, expiry, replay, password replacement, or all-session revocation after reset.

Those remain separate bounded P6 slices. Real staging execution remains external and requires direct authorization after the full scenario source contracts are merged.
