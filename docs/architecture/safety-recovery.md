# Safety and Recovery Foundation

Status: deterministic foundation

## Purpose

Safety and Recovery data is self-reported product context. It is not a diagnosis, medical assessment or treatment recommendation.

The first version stores limitations and recovery check-ins as normalized, revisioned records and produces a deterministic readiness result. It does not call a model provider.

## Data model

### `user_limitations`

One row represents one self-reported active or resolved limitation. A limitation contains:

- kind and body region;
- side and user-reported severity;
- explicit training impact;
- optional movement patterns;
- onset/resolution dates;
- optional notes.

Training impact is selected explicitly by the user:

- `monitor`;
- `reduce_load`;
- `avoid_movement`;
- `pause_training`.

The backend does not infer `pause_training` or `avoid_movement` from note text.

### `recovery_check_ins`

One row represents a point-in-time self-report. Supported numeric signals are:

- sleep duration and quality;
- fatigue;
- soreness;
- stress;
- pain interference;
- readiness.

At least one signal is required. Values use bounded product scales rather than clinical interpretations.

## Deterministic Coach pipeline

```text
POST /v1/coach/safety/runs
→ authenticated user-scoped context query
→ immutable context snapshot without raw notes
→ Safety Recovery Readiness Worker
→ persisted agent run
→ completed or typed rejected Coach run
```

Raw notes remain in normalized storage. Coach context contains only `notesPresent`, preventing free-text content from influencing the deterministic pipeline or a future model prompt.

## Policy

The readiness worker:

- requires a sufficiently recent recovery check-in;
- reports movement patterns that must be avoided;
- applies deterministic load multipliers for poor recovery signals;
- hard-blocks only an explicit active `pause_training` limitation;
- never approves automatic application;
- requires explicit confirmation whenever the result is not fully ready or an active limitation exists.

A movement-specific `avoid_movement` limitation does not globally block all training. Future proposal guardrails must match exercises to movement patterns and exclude only affected movements.

## Synchronization

Canonical entity aliases:

- `userLimitations`, `user_limitations`, `limitations`;
- `recoveryCheckIns`, `recovery_check_ins`.

All operations use the existing revision, idempotency, ownership and conflict rules in `SyncService`. Ownership fields are never accepted from a client payload.

Apply migration `0007_safety_recovery` before enabling sync or Coach routes that depend on these tables.
