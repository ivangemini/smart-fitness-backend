# Smart Fitness Backend Current Status

Updated: 2026-08-22

This file is the short mutable backend checkpoint. **Live branch/commit/PR/CI truth must be read from Git/GitHub, not copied from this file.** Exact source, migrations, tests, CI and Git history override it if stale. Stable backend architecture belongs in `docs/project-context.md`; restart state belongs in `docs/handoffs/latest.md`.

## Current checkpoint

Repository: `ivangemini/smart-fitness-backend`.

Checkpoint verified against GitHub after #330.

- routine CI class: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Phase 18 P18-A through P18-H remains source/CI-complete for reviewed scope;
- Admin v5-v12 PR #305 is merged and no longer a pending production-authorization merge gate;
- PR #330 disabled automatic Vercel Git deployments for Admin; VPS/GitHub Actions is the authoritative Admin source-deploy path and Vercel is retained only as temporary rollback infrastructure.

## Reviewed authority at this checkpoint

### Knowledge & Learning

Backend source owns canonical Knowledge persistence/publication, exact-version article/quiz authority, private account-owned learning state, reviewed learning paths and deterministic Coach → Learn recommendation evaluation.

The production mapping registry may remain intentionally empty until approved canonical `findingCode → articleId` mappings exist. Empty mappings are an editorial/product activation state, not missing runtime infrastructure. Runtime/model code must not synthesize article IDs or fallback canonical lessons.

### Admin

The merged v5-v12 baseline from #305 provides read-only operational visibility. It preserves the browser → Next.js BFF → backend boundary and does not make ordinary authenticated users administrators.

Automatic Vercel Git deployment is disabled. Admin source deployment is handled through the VPS/GitHub Actions path. This does not authorize backend restart, database migration execution, provider activation, credential changes or destructive production actions.

## Workstreams observed at this checkpoint

### #324 — backend impact-aware agent tooling

#324 was open when this checkpoint was written and proposed:

- `config/agent-backend-graph.json`;
- `docs/agent/README.md`;
- `agent:preflight`, `agent:impact`, `agent:graph`, `agent:validate`, `agent:check` and tooling tests;
- permanent Agent navigation integrity in ordinary Backend CI.

Re-check its exact live state/head/CI in GitHub before acting. Do not create a competing backend agent-tooling framework in parallel while it remains active.

### #325 — audited Admin write-plane

#325 was open when this checkpoint was written and proposed persisted admin roles/permissions/audit events/account controls/feature flags and explicit permission-gated write routes, plus migration `0056_admin_control_plane.sql`.

Re-check its live state before relying on these contracts. A proposed or merged source change is still not evidence that its database migration or production backend rollout executed.

## Independent external evidence

Phase 14 provider/native/device gates remain separate from source completion:

- Push configured APNs/FCM and physical-device evidence;
- Labs configured storage/model plus physical-device import evidence;
- signed HealthKit/Health Connect evidence;
- remaining Stories device/runtime evidence.

## Next execution order

1. Resolve exact current backend refs/open PRs/CI from GitHub before continuing from this checkpoint.
2. If #324 remains active, review/merge only after its exact final head passes required Backend CI; once merged, use its tooling rather than duplicating it.
3. If #325 remains active, review it independently and require exact final-head Backend CI, Backend PostgreSQL CI and Account Deletion Receipt CI as applicable to its migration/control-plane scope.
4. Treat any #325 production rollout/migration execution as a deliberate operation distinct from source merge and Admin source deployment.
5. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears.
6. Keep Coach → Learn fail closed until approved canonical mappings exist.
7. Continue Phase 14 external evidence only when prerequisites are available.

## Reference surfaces

- stable backend context: `docs/project-context.md`;
- latest handoff: `docs/handoffs/latest.md`;
- literal API inventory: `docs/api-reference.md`;
- literal schema inventory: `docs/data-model.md`;
- architecture index: `docs/architecture/README.md`;
- cross-repository forward sequencing: mobile `docs/implementation-plan.md`.
