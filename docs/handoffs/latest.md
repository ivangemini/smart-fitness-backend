# Latest Handoff

Updated: 2026-08-14

Exact Git history, source, migrations and tests override this handoff if it becomes stale.

## Checkpoint

Repository: `ivangemini/smart-fitness-backend`.

Latest runtime/source merge before this documentation synchronization: `404963da88939ab2913a5f8a72ae90a51f77459f` (#234). Documentation-only merges may advance `main` without changing that runtime/source baseline.

Recent merged Phase 14-adjacent backend source:

- Stories S10 #229;
- Phase 12 Labs #230;
- push delivery contracts #231;
- persistent push registrations/API #232;
- current-device logout cleanup #233;
- remote-session/revoke-others cleanup #234.

There are no open backend runtime/source PRs at this checkpoint before the docs synchronization PR.

Prepared next branch:

- `feat/p14-push-delivery-outbox-worker`;
- based exactly on runtime/source baseline `404963d`;
- no additional commit yet;
- no overlapping runtime/source PR exists.

Routine backend CI remains on `[self-hosted, linux, x64, hermes-backend-ci]`.

## Most recent runtime/source merge — #234

PR #234 completed push-registration cleanup for remote authenticated session revocation.

Final validated PR head:

`4145b7cad3e87ba53f87e413e76864ba79576a2c`

Squash merge runtime/source baseline:

`404963da88939ab2913a5f8a72ae90a51f77459f`

Exact-head evidence before merge:

- Backend CI: green;
- Backend PostgreSQL CI: green;
- review threads: 0.

Behavior:

- owned remote session delete revokes that session and invalidates its device registration in one transaction;
- revoke-others uses set-based session revocation and invalidates exactly the returned non-current device IDs;
- current session/device remains active;
- ownership-safe not-found/current-session rejection behavior is preserved.

PostgreSQL diagnostic evidence deliberately uses independent native-key queries because legacy `sessions.device_id` and push registration `device_id` use different SQL types (`uuid` vs varchar/text). Do not reintroduce an invalid cross-schema join merely for diagnostics.

## Push lifecycle baseline to preserve

### #232 registration boundary

- owner/device persistent registration;
- migration/journal/schema parity;
- authenticated register/unregister routes;
- platform/provider validation;
- atomic token/account handoff;
- no reusable credential in normal registration response;
- technical inventory and export exclusion;
- account-owned cleanup semantics.

### #233 current logout cleanup

- current authenticated session revocation and current-device registration invalidation are server-owned and transactional;
- unrelated account devices are not invalidated.

### #234 remote revocation cleanup

- remote session delete + revoke-others converge session and registration eligibility;
- current device survives revoke-others.

Online session cleanup is therefore source-complete. The unresolved privacy case is **offline local logout**, where no server transaction can run until reconnect/expiry/another reviewed convergence path.

## Next bounded workstream — durable push outbox/delivery worker

Implement on `feat/p14-push-delivery-outbox-worker`.

Required architecture:

- durable PostgreSQL outbox jobs;
- per-device/registration delivery reference without unnecessary raw credential duplication;
- atomic lease/claim semantics for concurrent workers;
- bounded retry/backoff through the existing push retry policy;
- provider send boundary injected as a dependency rather than activated credentials;
- stale-worker protection through claim identity;
- deterministic retry/terminal outcomes;
- permanent invalid-token result may invalidate only the exact registration/token version used for that attempt;
- delayed provider responses must never invalidate a newer credential registered after the attempt began;
- migration/schema/privacy/account-deletion coverage for any new persistent table/state;
- focused unit tests + PostgreSQL lifecycle evidence;
- exact-head Backend CI and PostgreSQL CI before merge.

Do not open an overlapping runtime/source PR while this bounded worker owns its schema/store/worker files.

## After the worker

Next non-overlapping push packages are expected to be:

1. event/outbox enqueue composition for eligible notifications;
2. concrete APNs/FCM adapter(s) behind the provider-neutral contract;
3. permanent invalid-token/provider feedback integration;
4. notification content/privacy/deep-link semantics;
5. Story interaction external push composition;
6. offline logout/reconnect convergence;
7. provider/device/deployment evidence under explicit authorization.

Native permission UX and device credential acquisition/rotation remain mobile/native work and are not part of the backend worker PR.

## Labs coordination

Backend Labs #230 remains source-complete/provider-neutral. Mobile interpretation composition and confirmed-result presentation are now merged through mobile #654/#657.

Do not add a duplicate backend interpretation layer. Future Labs backend work should be provider/runtime/deployment evidence or a concrete reproduced defect.

## Stories coordination

Stories S10 source is merged across repositories. Remaining work is runtime evidence plus bounded reproduced defects; preserve server-authoritative Social ownership/privacy.

## Required validation

Applicable exact-head backend gates:

- Backend CI;
- Backend PostgreSQL CI;
- Account Deletion Receipt CI when persistent schema/privacy/account lifecycle changes trigger it.

Documentation-only updates may be ignored by routine workflow path filters, but runtime/source merge status must never be inferred from Markdown alone.

## Closed activation gates

Without direct authorization, do not:

- deploy backend code;
- execute production migrations;
- schedule/activate production workers;
- activate APNs/FCM or configure/rotate provider credentials;
- access/mutate production data;
- perform destructive production cleanup;
- change DNS;
- publish OTA/EAS;
- run native build/install/release actions;
- activate production.
