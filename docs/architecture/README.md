# Backend Architecture Index

Updated: 2026-08-05

This directory contains focused backend architecture evidence. Use this index instead of creating overlapping broad summaries.

For stable cross-repository orientation, read `../project-context.md`. For mutable state, read `../current-status.md`. For roadmap sequencing, read the mobile repository's `docs/implementation-plan.md`.

## AI Coach

- `ai-coach.md` — top-level Coach architecture and invariants.
- `ai-coach-pipeline.md` — orchestration, typed agents, deterministic workers, and validation.
- `ai-coach-delivery.md` — run execution and delivery behavior.
- `coach-proposal-confirmation.md` — explicit confirmation boundary.
- `safety-recovery.md` — deterministic Safety & Recovery architecture.
- `strength-strategy-confirmation.md` — Strength strategy confirmation evidence.

## Providers and delivery

- `provider-http-transport.md` — provider HTTP transport boundary.
- `resend-password-reset-delivery.md` — password-reset delivery adapter.
- `amazon-rekognition-classifier.md` — classifier adapter boundary.
- `amazon-rekognition-ocr.md` — OCR adapter boundary.

## Social and managed media

- `social-content-moderation.md` — proactive Social text moderation.
- `social-media-worker-runtime.md` — managed-media worker runtime.
- `media-moderation-calibration.md` — moderation calibration and evidence.

## Recovery and operations

- `safety-recovery.md` — Safety & Recovery domain.
- `provider-http-transport.md` — bounded provider transport and failure semantics.

Detailed privacy and lifecycle documents live under `../privacy/`; operational documents live under `../operations/`; deployment composition lives in `../deployment.md`.

## Maintenance rule

Update this index when a focused architecture document is added, renamed, superseded, or removed.

Do not add generic `backend-architecture.md`, `system-overview.md`, or `data-sync.md` files unless a future audit proves that the project context, implementation plan, and focused documents cannot represent the required information without material ambiguity.
