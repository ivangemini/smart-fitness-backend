# Staging managed-media worker-order composition

## Purpose

This source-only composition verifies the recovery-first managed-media worker order using existing exact-owner operations and synthetic-owned work while all public provider-backed capabilities remain disabled.

The order is fixed:

1. stale upload expiry;
2. deleted-asset cleanup;
3. derivative-delivery recovery;
4. moderation recovery;
5. moderation processing with an `allow` decision;
6. derivative-delivery processing.

Actual worker scheduling, process-manager configuration, deployment, and real staging execution remain separate externally authorized actions.

## Input boundary

The composition receives a strict staging plan, its exact confirmation string, an injected clock, and an adapter whose methods are already bound to exact synthetic owner/asset work.

The adapter exposes no owner ID, asset ID, object key, processing token, lease timestamp, URL, hash, or provider payload to the composition. Each method must call the existing exact-owner evidence boundary and must not call a global ready list, expired-row list, processing batch, recovery batch, or cleanup-claim selector that could select unrelated staging rows.

Distinct synthetic-owned fixtures may be used for expiry, cleanup, recovery, and processing because their lifecycle prerequisites conflict. Every fixture remains subject to its existing mandatory cleanup contract.

## Verification

The composition:

- verifies public provider-backed capabilities are disabled before any work;
- runs the six operations in the fixed recovery-first order;
- validates every returned evidence version, scenario, success flag, replay/readback requirements, and plan identity;
- requires moderation processing to produce `allow` before derivative-delivery processing;
- stops after the first failed or malformed operation evidence;
- still rechecks disabled capabilities after a bounded operation failure when the initial check passed;
- emits only fixed aggregate booleans, step outcomes, staging-plan identity, and timestamps;
- never includes raw exceptions or operation-specific identifiers in evidence.

## Failure behavior

A failed capability check prevents all work. A failed operation prevents every later operation. A final capability-state mismatch fails the composition even when all ordered operations succeeded.

The composition does not retry operations. Retry, replay, state-version compare-and-set, lease recovery, object deletion, and cleanup semantics remain owned by the existing exact-owner boundaries.

## Non-goals and prohibited actions

This slice does not:

- schedule or start worker processes;
- call real providers or staging in CI;
- create or change credentials, buckets, CDN, DNS, sender domains, or infrastructure;
- deploy backend or workers;
- run migrations outside CI;
- activate product capabilities;
- change public routes, DTOs, persistence schemas, lifecycle states or reasons, moderation policy, delivery descriptors, retry policy, retention, legal holds, or cleanup ordering;
- perform native builds, installation, OTA/EAS publication, or production actions.
