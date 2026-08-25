# Backend Architecture Index

Updated: 2026-08-25

This directory contains focused backend architecture evidence. Use this index instead of creating overlapping broad summaries.

Documentation roles:

- `../project-context.md` — **canonical detailed backend baseline**;
- `../current-status.md` — short mutable checkpoint;
- `../handoffs/latest.md` — continuation/restart state;
- `../api-reference.md` — test-checked literal Fastify route inventory;
- `../data-model.md` — test-checked exported Drizzle schema inventory;
- mobile `docs/implementation-plan.md` — cross-repository forward sequencing.

## AI Coach

- `ai-coach.md` — top-level Coach architecture and invariants.
- `ai-coach-pipeline.md` — orchestration, typed agents, deterministic workers, and validation.
- `ai-coach-delivery.md` — run execution and delivery behavior.
- `coach-proposal-confirmation.md` — explicit confirmation boundary.
- `safety-recovery.md` — deterministic Safety & Recovery architecture.
- `strength-strategy-confirmation.md` — Strength strategy confirmation evidence.

## Knowledge & Learning

- `knowledge-content-foundation.md` — Phase 18 provider-neutral versioned Knowledge contracts, evidence/quiz/publication boundaries, shared/private data separation and persistence/API direction.
- `knowledge-persistence-reader.md` — P18-A canonical Knowledge persistence, immutable localized versions and fail-closed published-reader boundary.
- `knowledge-editorial-pipeline.md` — P18-B bounded provider-neutral editorial generation, independent verification/validation and review-readiness boundary.
- `knowledge-quiz-bank.md` — P18-D exact-version quiz eligibility, opaque runtime authority, presentation-safe assembly and server-side evaluation boundary.
- `coach-knowledge-finding-authority.md` — P18-G prerequisite typed finding provenance from existing deterministic persisted Combined Coach runs, with fail-closed source-policy and issue-identity validation.

## Labs

- `labs-model-exposure-policy.md` — confirmed-structured-facts-only Labs → Coach/model boundary and prohibited raw-document/OCR/provider exposure.

## Providers and delivery

- `provider-http-transport.md` — provider HTTP transport boundary.
- `resend-password-reset-delivery.md` — password-reset delivery adapter.
- `amazon-rekognition-classifier.md` — classifier adapter boundary.
- `amazon-rekognition-ocr.md` — OCR adapter boundary.
- `openai-compatible-media-moderation.md` — vision classifier/OCR adapter using the existing OpenAI-compatible moderation credentials while preserving the managed-media fail-closed policy boundary.

Push registration/outbox/Story delivery source state is summarized canonically in `../project-context.md`; source/API/schema truth is linked from `../api-reference.md` and `../data-model.md` rather than duplicated here.

## Social and managed media

- `social-content-moderation.md` — proactive Social text moderation.
- `social-media-worker-runtime.md` — managed-media worker runtime.
- `media-moderation-calibration.md` — moderation calibration and evidence.

## Reference surfaces

- `../api-reference.md` — source-checked route inventory; use it before adding or changing endpoints.
- `../data-model.md` — source-checked schema/table inventory; use it before adding or changing persistent ownership/state.

Detailed privacy and lifecycle documents live under `../privacy/`; operational documents live under `../operations/`; deployment composition lives in `../deployment.md`.

## Maintenance rule

Update this index when a focused architecture document is added, renamed, superseded or removed.

Do not add generic `backend-architecture.md`, `system-overview.md` or duplicate `data-sync.md` files unless a future audit proves the canonical baseline plus focused documents cannot represent the required information without material ambiguity.
