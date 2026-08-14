# Smart Fitness Backend Current Status

Updated: 2026-08-14

Exact Git history, source, migrations and tests override this checkpoint if it becomes stale.

## Verified repository baseline

Repository: `ivangemini/smart-fitness-backend`.

Latest runtime/source merge before this documentation synchronization: `404963da88939ab2913a5f8a72ae90a51f77459f` (#234). Documentation-only merges may advance `main` without changing that runtime/source baseline.

Recent merged product/source baseline includes:

- Stories S10 #229;
- Phase 12 Labs #230;
- push delivery contracts #231;
- persistent push registrations/API #232;
- current-device logout cleanup #233;
- remote-session/revoke-others push cleanup #234.

There are no open backend runtime/source PRs at this checkpoint before the docs synchronization PR.

Prepared next source branch:

- `feat/p14-push-delivery-outbox-worker`;
- currently points to runtime/source baseline `404963d` with no additional commit.

Routine backend validation remains on `[self-hosted, linux, x64, hermes-backend-ci]`.

No source or CI completion authorizes deployment, production migrations, provider activation, production worker scheduling, credentials, production data access, OTA/EAS/native release actions or production activation.

## Push delivery source status

### Provider-neutral contracts — #231

Merged typed delivery/retry boundaries remain the base contract for later provider adapters and worker orchestration.

### Persistent registrations/API — #232

Merged behavior includes:

- migration `0051_push_device_registrations` registered in the Drizzle journal;
- owner/device-scoped registration persistence;
- authenticated register/unregister routes;
- strict platform/provider validation;
- active registration listing/invalidation store;
- atomic provider/token handoff between accounts;
- registration responses that do not echo reusable credentials;
- logger/export/privacy boundaries that keep routing credentials out of ordinary exposure;
- account-owned cleanup semantics.

### Current-device logout lifecycle — #233

Authenticated logout now performs server-owned cleanup in one database transaction:

- revoke the current session;
- invalidate the current authenticated device push registration;
- leave unrelated account device registrations untouched.

### Remote-session lifecycle — #234

Merged source now covers remote authenticated session revocation:

- `DELETE /v1/auth/sessions/:sessionId` revokes the owned remote session and invalidates that session device registration transactionally;
- `POST /v1/auth/sessions/revoke-others` revokes active non-current sessions with a set-based update and invalidates exactly the returned device IDs;
- current session/device remains active during revoke-others;
- existing ownership-safe/current-session rejection behavior is preserved.

Final exact PR head `4145b7cad3e87ba53f87e413e76864ba79576a2c` passed Backend CI and Backend PostgreSQL CI and had zero review threads before squash merge to runtime/source baseline `404963d`.

During PostgreSQL validation, diagnostic SQL was corrected to avoid joining incompatible legacy/native device ID types (`sessions.device_id` UUID vs push registration `device_id` varchar/text). Push state and session state are asserted independently using their native keys.

## Current next backend source package

Branch: `feat/p14-push-delivery-outbox-worker`.

Target: durable provider-neutral push outbox/delivery worker.

Required properties:

- durable PostgreSQL per-device/registration jobs;
- claim/lease semantics for concurrent workers;
- bounded retry/backoff using the existing push retry policy;
- injected provider transport boundary;
- stale-worker protection through claim identity;
- deterministic retry/terminal state;
- permanent invalid-token feedback scoped to the exact attempted registration/token version so delayed provider responses cannot invalidate a newer credential;
- no unnecessary raw credential duplication in ordinary outbox payloads;
- migration/schema/privacy/account deletion coverage where applicable;
- exact-head Backend CI and PostgreSQL CI before merge.

Out of scope for this package:

- live APNs/FCM activation;
- provider credentials;
- worker scheduling in production;
- backend deployment or production migration execution;
- native permission prompts/build/install;
- OTA/EAS or production data access.

## Later push work after the worker

Still required before real external delivery activation:

1. enqueue composition from eligible notification events;
2. concrete provider adapter(s);
3. provider permanent-invalid-token feedback into registration state;
4. offline logout/reconnect convergence policy;
5. notification content/privacy and deep-link semantics;
6. Story interaction external delivery composition;
7. physical-device and second-account/device isolation evidence;
8. production deployment/migration/worker/provider authorization.

Online logout and remote session cleanup are already source-complete and must not be duplicated.

## Labs backend state

Phase 12 Labs backend #230 remains merged and provider-neutral/fail-closed.

Backend source includes owner-scoped documents/results/jobs, private ingestion seams, review-before-confirmation, confirmed read models, bounded interpretation context/orchestration/audit, privacy/export/account-deletion lifecycle and fail-closed provider injection.

Mobile source has now completed interpretation context and confirmed-result presentation through #654/#657. Remaining Labs work is provider/native/runtime activation, not a missing backend interpretation source layer.

## Stories backend state

Stories S10 #229 is merged and server-authoritative. Remaining Phase 14 Stories work is runtime/deployment/device evidence and bounded fixes for reproduced defects.

Stories remain outside private revisioned `AppState` synchronization.

## Validation contract

Backend source heads require the applicable exact-head workflows:

1. Backend CI — lint, Prettier, build, production configuration validation and full test suite.
2. Backend PostgreSQL CI — migration application/idempotency, migrated schema, API/domain integration and sync correctness.
3. Account Deletion Receipt CI — when schema/privacy/account lifecycle surfaces require it.

CI/source completion is not deployed-environment/provider/device/release evidence.

## Remaining authorization gates

Do not perform without direct authorization:

- backend deployment;
- production migration execution;
- production worker scheduling/activation;
- provider credentials or APNs/FCM activation;
- production object/provider operations;
- production data access/mutation;
- destructive cleanup;
- DNS changes;
- native build/install, OTA/EAS or store release actions.
