# Cross-surface account deletion

Status: P9-B2 fail-closed source plan.

This document defines what Smart Fitness may call a completed account deletion across the backend, mobile application and operational surfaces. It does not execute provider/object deletion, remove legal holds, deploy workers or claim that production infrastructure is configured.

The executable model is `src/privacy/account-deletion-plan.ts`. Its tests cross-check every account-linked surface in `src/privacy/operational-retention-registry.ts`.

## Completion definition

Account deletion is complete only when all applicable conditions are true:

1. The active account and current password were verified.
2. No active or unknown legal hold blocks destructive cleanup.
3. Private quarantine and normalized media origins were deleted or proven not applicable.
4. Approved delivery derivatives were deleted or proven not applicable.
5. External provider data has a verified deletion/non-retention result or an authorized bounded exception.
6. Review-evidence exports have been deleted, are not applicable, or have an authorized bounded exception.
7. The PostgreSQL user row and account-owned cascades were committed.
8. A durable privacy-safe confirmation can resolve a lost HTTP response after restart.
9. The mobile removes all inventoried account-linked local data.
10. The mobile removes cached session metadata and native tokens.
11. The mobile cleanup marker is removed only after both local cleanup paths finish.

A successful HTTP response alone is not the definition of completion. A database cascade alone is not the definition of external byte deletion.

## Ordered backend boundary

The current backend already verifies the current password, blocks active media legal holds, deletes private origins and delivery derivatives before deleting the user row, and leaves the user intact when provider cleanup fails.

The source model makes that ordering explicit:

- authentication;
- exceptional-retention preflight;
- private-origin cleanup;
- delivery-derivative cleanup;
- provider/evidence disposition;
- database deletion;
- durable outcome confirmation.

Database deletion is allowed only after all applicable pre-database surfaces are completed or explicitly not applicable.

## Retry and partial failure

### Before database deletion

A failed password, active/unknown legal hold, unavailable object storage, unavailable delivery provider, unknown evidence export or unknown provider disposition blocks the database effect.

Media cleanup operations are expected to be idempotent and restart-safe. Durable operation state, attempts and bounded error codes provide recovery evidence. A retry may continue from already completed byte cleanup.

### After external cleanup but before database deletion

The account row remains. A retry may observe media records already marked deleted or cleanup timestamps already recorded. This is a recoverable intermediate state and must not recreate public delivery.

### After database commit but before HTTP response

This is the critical unresolved boundary. The account may be deleted on the server while the mobile does not receive confirmation and therefore cannot safely decide whether to erase offline account data.

The model represents this as `confirmation_required`, not `completed`. A durable opaque deletion receipt/status mechanism is required before the end-to-end lost-response boundary can be claimed complete.

The status mechanism must:

- use an opaque request identity and secret that the mobile persists before submission;
- survive deletion of the user row and process restart;
- return only bounded states such as pending, blocked or completed;
- never expose email, user ID, object keys, provider payloads, credentials or raw errors;
- support idempotent replay;
- expire and delete receipt metadata after a bounded recovery period;
- distinguish a request that never reached the server from a completed deletion.

This slice intentionally does not add the receipt table/API yet. It establishes the invariant and prevents documentation or UI from claiming uncertain-response completion.

## Mobile boundary

After authoritative server confirmation, the mobile deletion path removes:

- the main application snapshot;
- all exported account-scoped sync metadata, queues, cursors and conflict state;
- safety/recovery review state;
- aggregate local-state diagnostics;
- user-keyed Nutrition and Social caches;
- tokenless cached session metadata;
- native access and refresh tokens.

A durable cleanup marker resumes an interrupted local cleanup and prevents a deleted session from being restored. The marker remains until both account data and authentication cleanup finish.

The current mobile intentionally does not erase local account data after an unclassified transport error. Without the durable server receipt, doing so could destroy offline data when the server never accepted the deletion request.

## Operational surface mapping

The deletion plan maps every operational surface classified as either:

- `account_scoped_cleanup_required`; or
- `exceptional_retention_review_required`.

Direct cleanup surfaces include private media origins and delivery derivatives. Exceptional review surfaces include backups, email/provider processing, review evidence and incident copies.

Application/reverse-proxy logs are minimized operational aggregates rather than primary account records, but still require bounded retention. CI/release evidence and shared catalogs are not account-scoped.

## Privacy-safe status

`createAccountDeletionStatusSnapshot` constructs a bounded versioned status field by field:

- plan version;
- stage;
- bounded blocker code;
- whether the database effect is currently allowed;
- whether server deletion is complete;
- whether local cleanup remains required.

Arbitrary input cannot enter the snapshot. Raw identifiers, object keys, provider content and credentials are excluded.

## Stop conditions

Do not proceed with database deletion when:

- authentication is incomplete;
- legal-hold state is active or unknown;
- required private or delivery cleanup is incomplete;
- provider disposition is unknown;
- review-evidence export disposition is unknown;
- a required cleanup provider is unavailable;
- a database transaction fails.

Do not report end-to-end completion when:

- the server response is lost and no durable receipt exists;
- mobile account-data cleanup is incomplete;
- mobile authentication cleanup is incomplete;
- a cleanup marker remains;
- external bytes or exceptional retention are merely assumed deleted.

## Next source slice

The next correctness slice should implement the durable deletion request/receipt boundary and mobile restart reconciliation. It must be PostgreSQL-backed, user-scoped before deletion, opaque after deletion, replay-safe, bounded in retention and tested for:

- request never reached server;
- provider cleanup blocked;
- database rollback;
- database commit followed by lost response;
- process restart;
- duplicate delivery;
- conflicting request reuse;
- local cleanup continuation only after authoritative completion.

No provider/staging execution, deployment, migration outside CI, native build, OTA publication, object deletion or legal-hold mutation is authorized by this plan.
