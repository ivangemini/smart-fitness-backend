# Latest Handoff

Updated: 2026-08-16

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline before this branch: `b1643893fc42c57ceaaa54094a1c1c4e1e58b068` (#252).

Phase 14 push source is prepared through concrete APNs/FCM transports, durable delivery, registration lifecycle hardening, privacy-safe readiness tooling and one-shot operational entrypoints. Remaining push work is configured-provider/device/deployment evidence and rollout rather than another provider-neutral worker implementation.

## Current Labs runtime package

This branch wires the already implemented structured Labs interpretation provider into normal application composition behind a new explicit gate:

- `LAB_INTERPRETATION_ENABLED=false` by default;
- activation requires the existing configured `StructuredModelClient` runtime;
- `createApp()` composes `StructuredModelLabInterpretationProvider` when explicitly enabled;
- manual provider overrides continue to work for tests/specialized composition;
- confirmed structured Labs context remains the only interpretation input;
- interpretation output remains versioned, bounded and provenance-bearing.

The branch does **not** activate Labs private storage, extraction/OCR processing, provider credentials, deployment, migrations or worker scheduling.

## Invariants to preserve

- Labs extracted values require user review before becoming confirmed health history;
- interpretation consumes confirmed structured facts, not raw document bytes/OCR drafts;
- model/provider activation remains explicit and server-side;
- provider secrets and raw provider payloads never enter mobile DTOs;
- automatic diagnosis, prescriptions, pharmacology protocols or medication dosing remain outside product scope;
- push delivery remains staged, privacy-minimized and rollback-capable;
- production data and environment files must not be destructively modified.

## Next work

After this branch is green and merged:

1. inspect and compose the Labs private-storage + extraction worker runtime without conflating moderation OCR with lab extraction semantics;
2. add the mobile PDF picker through the normal Expo dependency/lockfile install path and native validation;
3. wire iOS HealthKit / Android Health Connect adapters against the existing provider-neutral daily-step contract;
4. collect configured-provider and physical-device evidence for push/Labs/Steps;
5. update status/roadmap after each material runtime checkpoint.

Direct authorization for these bounded runtime/native/deployment workstreams has been recorded in the cross-repository roadmap. Credentials remain backend-only and destructive production actions remain prohibited.
