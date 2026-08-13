# Phase 14 — Active backend workstreams

Updated: 2026-08-13

Status: explicitly prioritized and authorized for source implementation.

Cross-repository source of truth: mobile `docs/roadmap/phase14-active-workstreams.md`.

## Baseline

- Backend main: `0b868611cc3bcca83434808acb99861c7e8eab75` — merged Phase 12 Labs foundation.
- Stories S10 backend PR #229 is merged before this baseline.
- Mobile main at activation checkpoint: `ada5d58f70dc9192ba893189b09518f7109566d4` — merged Phase 13 Companion v1.
- No open PR existed in either repository at this checkpoint.

## Active backend scope

### P14-A Labs completion

- production-capable but configuration-gated extraction/OCR provider composition;
- processing worker lifecycle, bounded retry, observability and failure handling;
- confirmed-data-only structured interpretation runtime;
- explicit minimum-context Companion/Coach tool exposure policy;
- preserve ownership, provenance, audit, privacy export and account deletion;
- provider credentials/deployment/production migration execution remain controlled activation actions.

### P14-B Stories runtime completion

- validate the already merged S10 migration/API/runtime contract in an authorized environment;
- repair demonstrated runtime defects only;
- preserve audience, privacy, moderation, idempotency, Archive/Highlight and rollout contracts;
- do not expand into DMs, ranking, video or richer composition.

### P14-C Real push delivery

- owner-scoped device-token registration/revocation;
- token secrecy/redaction and privacy lifecycle;
- provider-neutral delivery transport;
- durable idempotent outbox/worker with bounded retries and invalid-token retirement;
- Story interaction notifications are the first consumer, not a delivery-core dependency;
- account deletion/device/session cleanup;
- no provider credentials or production activation in source control.

### P14-D Steps/native health

The backend does not need raw HealthKit/Health Connect sample ingestion for the first package. Mobile owns native read access and bounded daily aggregation. Any future server synchronization of health aggregates requires a separate privacy/sync contract. Do not add raw native-health sample storage speculatively.

## Execution and validation

The four workstreams may proceed in parallel when contracts/files do not overlap. Shared auth/privacy/configuration surfaces require deliberate integration.

Backend source heads require Backend CI plus relevant PostgreSQL and Account Deletion Receipt CI. Provider/runtime activation evidence is separate from source completeness.

## Deferred

- Companion pet/cosmetics expansion;
- feed ranking/retention;
- broad autonomous refactoring;
- raw HealthKit/Health Connect sample persistence.
