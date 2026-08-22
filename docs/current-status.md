# Smart Fitness Backend Current Status

Updated: 2026-08-22

This file is the short mutable backend checkpoint. **Live branch/commit/PR/CI truth must be read from Git/GitHub, not copied from this file.** Exact source, migrations, tests, CI and Git history override it if stale. Stable backend architecture belongs in `docs/project-context.md`; restart state belongs in `docs/handoffs/latest.md`.

## Current checkpoint

Repository: `ivangemini/smart-fitness-backend`.

Checkpoint verified against GitHub after CI-governance PR #333.

- routine CI class: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Phase 18 P18-A through P18-H remains source/CI-complete for reviewed scope;
- Admin v5-v12 PR #305 is merged and no longer a pending production-authorization merge gate;
- PR #330 disabled automatic Vercel Git deployments for Admin; VPS/GitHub Actions is the authoritative Admin source-deploy path and Vercel is retained only as temporary rollback infrastructure;
- PR #324 is merged and establishes the backend impact-aware agent tooling, authority graph and permanent Agent navigation integrity gate;
- PR #333 makes `Backend CI / validate` appear on every pull request, preserves a lightweight documentation-only path and the full non-documentation gate, and structurally deduplicates already-validated PR merge pushes.

## Reviewed authority at this checkpoint

### Agent/tooling and CI

The backend repository now owns an impact-aware agent layer through `config/agent-backend-graph.json`, `docs/agent/*` and the `agent:*` npm commands. Use that tooling rather than recreating a competing repository map or validation framework.

For pull requests, ordinary Backend CI is now protection-ready: documentation-only changes still receive the stable `Backend CI / validate` check context, while expensive audits/build/Admin/test steps remain reserved for non-documentation changes. Specialized PostgreSQL and Account Deletion Receipt workflows remain independent scope-specific gates.

### Knowledge & Learning

Backend source owns canonical Knowledge persistence/publication, exact-version article/quiz authority, private account-owned learning state, reviewed learning paths and deterministic Coach → Learn recommendation evaluation.

The production mapping registry may remain intentionally empty until approved canonical `findingCode → articleId` mappings exist. Empty mappings are an editorial/product activation state, not missing runtime infrastructure. Runtime/model code must not synthesize article IDs or fallback canonical lessons.

### Admin

The merged v5-v12 baseline from #305 provides read-only operational visibility. It preserves the browser → Next.js BFF → backend boundary and does not make ordinary authenticated users administrators.

Automatic Vercel Git deployment is disabled. Admin source deployment is handled through the VPS/GitHub Actions path. This does not authorize backend restart, database migration execution, provider activation, credential changes or destructive production actions.

## Active workstreams observed at this checkpoint

### #325 — audited Admin write-plane

#325 remains a distinct source/migration workstream proposing persisted admin roles/permissions/audit events/account controls/feature flags and explicit permission-gated write routes, plus migration `0056_admin_control_plane.sql`.

Re-check its exact current head and CI before acting. A proposed or merged source change is still not evidence that its database migration or production backend rollout executed.

### #332 — Phase 21 workout-set semantics

Draft #332 is the backend compatibility dependency for the active mobile Phase 21 Workout Assistant workstream. Its reviewed direction is additive workout-session schema v2 support for explicit `setType`/`supersetId` semantics while retaining released schema v1 compatibility and avoiding a database migration.

Re-check its exact current head and gates before relying on it. Mobile schema-v2 behavior must not be released before this backend dependency is merged and deployed.

## Independent external evidence

Phase 14 provider/native/device gates remain separate from source completion:

- Push configured APNs/FCM and physical-device evidence;
- Labs configured storage/model plus physical-device import evidence;
- signed HealthKit/Health Connect evidence;
- remaining Stories device/runtime evidence.

## Next execution order

1. Resolve exact current backend refs/open PRs/CI from GitHub before continuing from this checkpoint.
2. Use the merged #324 agent tooling to classify impact and validation; do not create a competing agent framework.
3. Continue #332 as the coordinated Phase 21 backend dependency; require exact-head ordinary Backend CI plus any triggered PostgreSQL gate before merge, then keep deployment distinct from source merge.
4. Review #325 independently and require exact final-head Backend CI, Backend PostgreSQL CI and Account Deletion Receipt CI as applicable to its migration/control-plane scope.
5. Treat any #325 production rollout/migration execution as a deliberate operation distinct from source merge and Admin source deployment.
6. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears.
7. Keep Coach → Learn fail closed until approved canonical mappings exist.
8. Continue Phase 14 external evidence only when prerequisites are available.

## Reference surfaces

- stable backend context: `docs/project-context.md`;
- latest handoff: `docs/handoffs/latest.md`;
- agent operating layer: `docs/agent/README.md`;
- backend authority graph: `config/agent-backend-graph.json`;
- literal API inventory: `docs/api-reference.md`;
- literal schema inventory: `docs/data-model.md`;
- architecture index: `docs/architecture/README.md`;
- cross-repository forward sequencing: mobile `docs/implementation-plan.md`.
