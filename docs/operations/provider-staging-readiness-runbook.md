# Provider staging readiness runbook

## Status and scope

This runbook consolidates the source-prepared P6 staging evidence boundaries. It does not authorize or perform a staging execution. A real run requires a separate direct instruction naming the isolated non-production environment, exact backend SHA, approved change ID, synthetic fixture namespace, provider resources, evidence destination, and operator.

The run must keep all released provider-backed product capabilities disabled. It validates provider and lifecycle readiness before product enablement; it never enables managed uploads, media moderation, immutable delivery, or password reset.

## Source boundaries

The consolidated sequence depends on these reviewed boundaries:

- `docs/operations/staging-smoke-runner.md` — strict target, plan, confirmation, bounded transport, and disabled-capability baseline;
- `docs/operations/staging-auth-smoke-scenario.md` — synthetic account/session lifecycle and cleanup;
- `docs/operations/staging-managed-media-smoke-scenario.md` — private quarantine and deletion contract;
- `docs/operations/staging-managed-media-cli.md` — redacted file/CLI/runtime boundary for the existing managed-media scenario;
- `docs/operations/staging-managed-media-delivery-observation.md` — trusted hostname, immutable cache, content identity, replay, leakage rejection, and deletion observation;
- `docs/operations/staging-managed-media-upload-expiry.md` — exact-owner stale upload expiry;
- `docs/operations/staging-managed-media-cleanup-evidence.md` — exact-owner private-origin and delivery cleanup replay;
- `docs/operations/staging-managed-media-worker-order-composition.md` — recovery-first worker ordering;
- `docs/operations/staging-password-reset-composition.md` — password reset, old-session revocation, replay rejection, new login, and cleanup.

Scenario-specific moderation and delivery processing/recovery documents remain authoritative for their exact-owner lifecycle contracts. This runbook does not replace their invariants.

## Authorization gate

Before any external request, record all of the following outside the repository:

1. written authorization for one isolated staging run;
2. exact deployed backend SHA and matching source revision;
3. approved staging API hostname and trusted reset-route hostname;
4. unique change ID and `synthetic-*` fixture namespace;
5. approved synthetic email/device identities and fixture media;
6. provider-resource ownership and environment separation;
7. create-only evidence destination and retention owner;
8. cleanup owner and incident contact;
9. rollback and emergency-disable authority.

Stop if any field is missing, ambiguous, shared with production, or does not match the strict staging plan.

## Preflight verification

The operator must prove, without printing secrets:

- the target is HTTPS, DNS-named, isolated staging, and not production, localhost, or an IP literal;
- the exact backend SHA is already deployed through the separately authorized deployment process;
- required migrations were applied by that deployment and the staging health endpoint is green;
- provider selectors are configured and operationally ready only for the approved staging resources;
- public capability flags remain disabled;
- credentials are supplied through the approved secret boundary and are absent from plans, command lines, files, logs, and evidence;
- sender/domain, private storage, immutable delivery, classifier, and OCR resources belong to staging;
- the evidence destination is empty and refuses overwrite;
- no continuous worker process, systemd unit, timer, or Docker worker profile is active for this evidence run.

## Evidence execution order

Use one exact plan identity for every plan-bound evidence document. Distinct synthetic-owned fixtures may be used when lifecycle prerequisites conflict, but every fixture must use the same approved namespace and mandatory cleanup policy.

### 1. Baseline

1. validate the strict staging plan and exact `STAGING:<changeId>:<backendSha>` confirmation;
2. verify `/health`;
3. verify `/v1/capabilities` and prove all provider-backed product capabilities are disabled;
4. record the exact backend SHA, API hostname, change ID, namespace, start time, and operator-controlled evidence destination.

### 2. Synthetic authentication

1. register or safely resume the approved synthetic account;
2. verify `/me`, refresh, refreshed `/me`, and identity continuity;
3. retain credentials, access/refresh tokens, and dynamic identifiers in memory only;
4. defer account deletion until all account-bound scenarios finish;
5. preserve a bounded cleanup path for every interrupted stage.

### 3. Managed-media lifecycle

Run only exact-owner operations for known synthetic assets:

1. private quarantine creation, upload completion, replay, owner readback, and deletion;
2. moderation processing and replay;
3. naturally expired moderation lease recovery and replay;
4. derivative-delivery processing, strict four-variant descriptor verification, replay, and owner readback;
5. naturally expired derivative-delivery lease recovery, immutable-prefix cleanup, replay, and owner readback;
6. immutable delivery observation: trusted HTTPS hostname, immutable cache, content identity, no private/signed-scope leakage, replay, deletion, and post-delete 404 observation;
7. stale `upload_pending` expiry for one exact synthetic-owned asset;
8. exact-owner deleted-asset cleanup and replay;
9. recovery-first worker-order composition: upload expiry, cleanup, delivery recovery, moderation recovery, moderation processing, then delivery processing.

Never use a global ready list, expired-row list, processing batch, recovery batch, or cleanup-claim selector for synthetic evidence if it could select unrelated staging rows.

### 4. Password reset

1. verify the send-only delivery runtime is configured and ready while the public password-reset capability remains disabled;
2. register the approved synthetic account/session if a dedicated fixture is required;
3. request reset and capture the one-time delivery lease in memory;
4. verify the trusted HTTPS reset route, exact path, single token query, matching opaque token, and bounded expiry;
5. reset the password;
6. prove both old access and old refresh tokens are rejected;
7. prove reset-token replay and old-password login are rejected;
8. log in with the new password;
9. delete the synthetic account and prove the new session is rejected;
10. execute bounded fallback cleanup after any interrupted stage.

No real password-reset email may be sent unless the separate run authorization explicitly permits one delivery to the approved synthetic mailbox.

### 5. Final cleanup and closure

1. delete every synthetic media asset and verify private-origin and delivery cleanup markers;
2. verify old public derivative URLs are unavailable;
3. delete every synthetic account and verify session rejection;
4. verify no synthetic row, object, delivery prefix, active lease, or incomplete cleanup operation remains within the approved namespace;
5. recheck `/v1/capabilities` and prove every provider-backed product capability remains disabled;
6. close database, transport, and provider runtime resources;
7. seal the create-only evidence bundle.

## Evidence bundle

The bundle may contain only strict versioned aggregate evidence documents, fixed step outcomes, timestamps, plan identity, hostnames already approved for evidence, and exact source/deployed SHAs.

It must not contain:

- credentials, secret names or values;
- emails, passwords, access/refresh/reset tokens, signed scope, or full idempotency keys;
- user, device, session, asset, claim, processing, or cleanup identifiers;
- object keys, media bytes, OCR text, hashes, reset URLs, public derivative URLs, provider endpoints, payloads, messages, or message IDs;
- database rows, response bodies, raw exceptions, stack traces, or unrestricted logs.

The final operator record must distinguish `passed`, `failed`, and `not_run` steps and must preserve the first failure stage.

## Stop conditions

Stop immediately and begin bounded cleanup if any of the following occurs:

- hostname, SHA, change ID, namespace, provider resource, or reset route differs from authorization;
- a public provider-backed capability is enabled before or after a scenario;
- a request would target production, localhost, an IP literal, or an unapproved provider resource;
- evidence output would include a secret or dynamic identifier;
- a global worker selector could touch unrelated staging rows;
- an exact-owner compare-and-set, replay, readback, deletion, or cleanup invariant fails;
- a reset link is not the exact trusted HTTPS route with one matching token query;
- old sessions, reset-token replay, old password, deleted assets, or deleted accounts remain usable;
- cleanup cannot prove the approved synthetic namespace is empty;
- the evidence destination already exists or permits overwrite.

Do not continue later scenarios after a failed stage merely to obtain a complete-looking report.

## Failure containment and cleanup

1. preserve the first aggregate failure stage without serializing the raw error;
2. stop new functional work;
3. recheck disabled capabilities when the initial capability check succeeded;
4. invoke only the bounded exact-owner or namespace-scoped cleanup path;
5. close all owned resources;
6. record incomplete cleanup as a separate failed step;
7. do not retry through both the composition and the underlying provider/domain contract;
8. do not start continuous workers to repair a one-shot evidence run;
9. require new authorization and a new change ID before another external attempt.

## Rollback and emergency disable

This runbook does not change product flags or worker activation, so normal completion requires no product rollback. If an external operator discovers accidental activation:

1. disable the affected product flag or worker gate through the separately authorized configuration process;
2. stop continuous worker processes without interrupting an in-flight deletion-plus-CAS operation;
3. preserve aggregate incident evidence;
4. complete bounded synthetic cleanup;
5. reverify disabled capabilities and health;
6. do not resume until the incident owner approves a new isolated run.

## Completion criteria

Source readiness is complete when all referenced boundaries exist on the exact reviewed SHA, full Backend CI is green, the consolidated runbook test passes, and canonical roadmap documents identify real non-production execution as an authorization-gated external action.

Operational staging readiness is not complete until an explicitly authorized real run produces a sealed redacted evidence bundle with every required scenario and cleanup step passed.
