# Backend technical data inventory

Status: source-level engineering inventory for P9-A.

This document maps the PostgreSQL data surface to purpose, ownership, retention/deletion behavior, transmission boundaries and current user controls. It is not a public privacy notice, a legal-basis determination or proof of regulatory compliance.

The executable registry is `src/privacy/backend-data-inventory.ts`. `tests/backend-data-inventory.test.ts` compares it with both the Drizzle schema object and the expected migrated table list, so a database table cannot be added without explicit classification.

## PostgreSQL groups

| Group                       | Representative data                                                                                 | Ownership               | Deletion boundary                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------- |
| Identity and authentication | Email, password hash, device/session metadata, refresh/reset token hashes                           | Account-owned           | Account cascade plus expiry/revocation paths                     |
| Push delivery operations    | Bounded notification copy, device target, idempotency, retry/lease state and provider result ID     | Account-owned           | Account cascade; shorter terminal cleanup remains future policy  |
| Data access controls        | Account/policy key, fixed-window timestamps and capped export-preparation attempt count             | Account-owned           | In-place window reset and account cascade                        |
| Fitness and profile         | Calculation inputs, weight, measurements, limitations, recovery check-ins                           | Account-owned           | Entity deletion/tombstones and account cascade                   |
| Workouts                    | Templates, programs, custom exercises, completed sessions, sets, RPE and safety provenance          | Account-owned           | Entity-specific controls and account cascade                     |
| Nutrition                   | Diary entries, meal templates, targets and account Nutrition library                                | Account-owned           | Entity-specific controls and account cascade                     |
| Synchronization control     | Versioned payloads, revisions, idempotency keys, cursors/conflicts and audit metadata               | Account-owned           | Terminal cleanup where implemented and account cascade           |
| Coach history               | Structured inputs/outputs, validation, hashes, attempts, latency and token usage                    | Account-owned           | Account cascade; independent maximum retention not yet defined   |
| Social identity/graph       | Public profile, follows, requests and blocks                                                        | Account-owned           | Relationship/profile controls and account cascade                |
| Social content/activity     | Posts, comments, reactions, notifications and rate-limit state                                      | Account-owned           | Content controls, cleanup and account cascade                    |
| Social safety/moderation    | Reports, decisions, restrictions, content hashes, signals and action history                        | Mixed policy-controlled | Table cascades plus explicit audit-policy requirements           |
| Social media governance     | Private object keys, hashes, moderation signals, review, appeals, cleanup, evidence and legal holds | Mixed policy-controlled | Asset/object cleanup, cascades and bounded legal-hold exceptions |
| Shared catalogs/cache       | Exercise/food reference data and provider cache                                                     | Service-shared          | Service/provider policy rather than account deletion             |

The registry contains all current public PostgreSQL tables exactly once.

## Sensitive and high-risk categories

### Authentication secrets

The server stores password hashes, refresh-token hashes and password-reset token hashes rather than plaintext credentials or tokens. Access and refresh signing secrets remain environment-only and are not database fields.

Push device registrations contain provider routing credentials and are therefore security-sensitive operational state. Those credentials remain backend-only and are excluded from Data Access Export candidate surfaces.

Expired/revoked session and reset-token cleanup intervals still need an explicit operational retention policy. Account deletion removes the owning user and cascaded authentication records.

### Push delivery operations

`push_delivery_outbox` stores one durable account/device delivery job with bounded title, body and destination plus idempotency, attempt, lease and terminal/provider-result metadata. It deliberately does **not** duplicate the APNs/FCM token and does not persist raw provider responses.

Workers resolve the current active device registration only after a durable claim. Claim-token fencing prevents stale workers from finalizing a newer lease. Invalid-token cleanup is conditional on the exact provider/token that was actually attempted; if that credential rotated before the provider response arrived, the newer credential remains active and the job returns to retryable state.

The outbox is account-owned and cascades with account deletion. A shorter cleanup policy for delivered/terminal jobs may be defined later, but no production worker or cleanup scheduler is activated by source completion. Outbox rows are internal operational copies and are excluded from Data Access Export table surfaces; canonical user-authored or received notification data remains governed by its source domain.

### Data-access export abuse controls

The export-preparation attempt table stores only the authenticated account ID, a bounded policy key, fixed-window timing, a capped count and an update timestamp. It does not store the submitted password, session/token material, selected surfaces or request body.

One compact row is reused per account and policy and resets in place when the fixed window changes. Account deletion cascades the row. A maximum stale-row cleanup interval is not yet codified, and the optional export route remains absent from default production composition.

### Fitness, nutrition and safety context

Weight, body measurements, profile calculation fields, limitations, recovery check-ins, workout history and nutrition history are account-owned product data. They support synchronization, deterministic calculations, progress views and bounded Coach inputs.

Unknown health/safety information remains unknown. The product does not store diagnoses, prescriptions, hidden medical inferences or pharmacology protocols as part of the approved scope.

### Coach processing

Coach tables retain versioned structured context/results, status, validation issues, snapshot hashes, provider/model identifiers where applicable, attempts, latency and token usage. Hidden chain-of-thought is not persisted.

Provider transmission is capability-gated and backend-only. A later policy must define maximum run-history retention, user export/deletion expectations and whether some derived audit metadata should have a shorter lifetime than the account.

### Social moderation and media

Text moderation runs store hashes, bounded category signals, decisions and provider/model audit metadata, not raw provider responses or raw moderated text in the moderation-run table.

Media governance can store private object keys, dimensions, hashes, bounded classifier/OCR signals, decisions, appeals and review evidence. Raw OCR text and raw provider payloads are excluded from the asset record.

Legal holds are an exceptional destructive-cleanup block, not a generic indefinite-retention mechanism. Each hold is source-bounded by a reason code and expiry. Before production activation, policy work must define who may create/release a hold, evidence access, notification requirements where applicable, maximum duration and deletion after expiry.

## Account deletion

The authenticated account-deletion endpoint derives ownership from the active session and verifies the current password. The user row is deleted only after authentication succeeds.

Current source uses ownership cascades for account-linked devices, sessions, push registrations, push delivery outbox rows, privacy-request attempt controls, private fitness/nutrition/workout records, synchronization state, Coach runs and Social records where declared. Object-storage cleanup remains an explicit workflow rather than assuming a database cascade deletes bytes from quarantine, moderation or delivery storage.

Mixed policy-controlled tables require additional care:

- event or evidence records without a direct cascade must not be assumed deleted merely because the account row is gone;
- active legal holds may block media-object cleanup until expiry;
- audit retention must have a documented purpose, access policy, maximum lifetime and deletion mechanism;
- legal-hold removal or destructive evidence deletion is never an autonomous source action.

## Transmission boundaries

### Mobile API

Authenticated routes receive bounded versioned DTOs. Ownership is always derived from the authenticated session, never trusted from payload `userId`, `ownerId` or `accountId` fields.

Synchronization transmits entity-specific payloads, revisions, device/session context and idempotency identity. It does not transmit the unrestricted mobile application snapshot as an opaque database replacement.

### Model, moderation and delivery providers

Provider calls are server-only, capability-gated and purpose-specific. Provider identifiers, prompts, payloads and credentials do not enter mobile contracts. Structured responses are validated before use.

Push delivery transports receive the current provider credential only at the injected transport boundary. The durable outbox itself does not persist that credential or raw provider responses.

Production provider activation remains disabled by default and requires separate staging/credential authorization.

### Food providers

Food search/barcode providers are proxied by the backend. Credentials remain server-only. Attribution and provider terms govern reuse and cache retention; permanent caching is not assumed.

### Public Social API

Approved Social profile/content fields may be visible to other users according to relationship and visibility rules. Private moderation, report, block, review, object-key and provider metadata must not be exposed through public DTOs.

## Non-table processing surfaces

The PostgreSQL registry is necessary but not sufficient. Follow-up P9 work must define and verify:

- Pino/application/container/reverse-proxy log fields and retention;
- database backup and restore retention/deletion behavior;
- private object-storage quarantine, normalized masters and delivery derivative cleanup;
- CDN/cache invalidation and expiry;
- email-delivery metadata and provider retention;
- model, moderation, OCR, push and food-provider request/response handling;
- CI/release evidence retention and access;
- support exports and reviewer evidence access;
- incident-response copies and authorized legal holds.

No source claim should imply that deleting a PostgreSQL row automatically deletes external provider data, backups, logs, object-storage bytes or CDN derivatives.

## Current user controls

Existing technical controls include:

- profile update and password change/reset;
- sign-out and session management;
- supported push registration/invalidation lifecycle;
- entity-specific create/edit/delete flows where implemented;
- explicit synchronization conflict resolution;
- Social relationship/content/report/appeal controls where implemented;
- authenticated account deletion.

The inventory does not claim a complete data export, per-category retention selector, universal record-level delete endpoint or finalized legal/policy notice.

## Next source priorities

1. Define log, backup, object-storage and provider retention contracts with owners and maximum durations.
2. Map account deletion across every non-database surface, including retry/recovery evidence.
3. Define consent/withdrawal and analytics minimization before enabling telemetry.
4. Define access roles, audit access and deletion for moderation/review evidence.
5. Produce technical evidence for legal/policy review without treating source completion as legal approval.

This inventory adds no provider activation, telemetry, deployment, production migration execution, worker schedule, destructive cleanup or production access.
