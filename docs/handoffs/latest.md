# Latest Handoff

Updated: 2026-08-05

## Checkpoint

Coach export lifecycle-hardening baseline:

- backend `main` before this slice: `ccea35967516b168e877e8803a8dd3c7c40c973d`;
- mobile `main`: `6df2278614b296e782e4edffb6b4895e7176f3a6`;
- backend PR #168 merged the sixth registered source projection, `coach_reviews_proposals_and_run_history`;
- no open mobile or backend pull requests existed before this branch was created;
- the mobile implementation plan still records five ownership-safe projections and requires synchronization after this backend hardening.

This file must be updated when a merged change materially alters the active roadmap package, supported surface list, blockers, repository baseline, or next safe action.

## Start-of-session checklist

1. Fetch exact current `main` for both repositories.
2. Inspect open pull requests and avoid overlapping active branches.
3. Read `AGENTS.md`, project context/status, mobile implementation plan, and relevant privacy/architecture documents.
4. Confirm the task is inside the approved package.
5. Work from a clean branch based on exact current `main`.

## Completed source boundary

The Coach projection:

- verifies an active authenticated owner;
- reads `coach_runs` and `coach_agent_runs` in one read-only repeatable-read transaction;
- explicitly parses all nine current request types;
- exposes bounded user-facing metrics, proposals, readiness, confirmation/application state, run status, and stage chronology;
- excludes IDs, idempotency, revisions, raw request/context/result/stage payloads, provider/model/usage metadata, prompts, hidden reasoning, raw errors, validation paths, and other-user data;
- validates domain/request/result/terminal consistency, timestamps, stage ownership, and stage sequence;
- uses deterministic ordering and fail-closed bounds of 500 runs and 5,000 stages;
- remains separate from preparation, route activation, assembly, archive generation, delivery, and mobile UI.

This hardening slice additionally:

- validates queued, running, and terminal stage timestamp shapes;
- rejects active or terminal stages under queued runs;
- rejects queued or running stages under terminal runs;
- rejects stage start/completion timestamps outside the parent run lifecycle window;
- adds focused pure tests without changing routes, schemas, migrations, persistence, projection DTOs, or activation state.

## Current continuation boundary

After this backend hardening merges:

1. Synchronize mobile `docs/implementation-plan.md`, `docs/current-status.md`, and `docs/handoffs/latest.md` from five to six implemented projections.
2. Re-check both repositories and open pull requests.
3. The only remaining raw candidate surface is `social_relationships_and_account_activity`.
4. Audit Social ownership and privacy semantics before implementation; separate authored-versus-received activity, other-user fields, relationship/block state, notifications, moderation/security records, and mixed-policy data.
5. After candidate projections, multi-surface assembly, audit/idempotency, pagination/snapshot semantics, secure delivery, and mobile integration remain separate reviewed scopes; do not infer authorization.

Future P9-D work must remain owner-scoped, allowlisted, bounded, provider-neutral, and covered by cross-user, deletion, overflow, secret-exclusion, malformed-data, lifecycle-integrity, and snapshot-consistency tests.

P9-B3 still requires exact provider/environment evidence and cannot be completed through assumptions. P9-C keeps every collection path fail closed.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route/provider activation, worker scheduling, archive generation, secure delivery, destructive cleanup, credential/DNS changes, production activation, OTA/EAS publication, or native release actions.

These require direct authorization.
