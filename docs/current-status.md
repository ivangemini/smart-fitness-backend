# Smart Fitness Backend Current Status

Updated: 2026-08-22

This file is the short mutable backend checkpoint. **Live branch/commit/PR/CI truth must be read from Git/GitHub, not copied from this file.** Exact source, migrations, tests, CI and Git history override it if stale. Stable backend architecture belongs in `docs/project-context.md`; restart state belongs in `docs/handoffs/latest.md`.

## Current checkpoint

Repository: `ivangemini/smart-fitness-backend`.

Checkpoint verified against GitHub after Admin audit-viewer PR #337.

- routine CI class: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Phase 18 P18-A through P18-H remains source/CI-complete for reviewed scope;
- Admin v5-v12 PR #305 remains merged;
- PR #330 disabled automatic Vercel Git deployments for Admin; VPS/GitHub Actions is the authoritative Admin source-deploy path and Vercel is retained only as temporary rollback infrastructure;
- PR #324 established the backend impact-aware agent tooling, authority graph and permanent Agent navigation integrity gate;
- PR #333 makes `Backend CI / validate` appear on every pull request, preserves a lightweight documentation-only path and the full non-documentation gate, and structurally deduplicates already-validated PR merge pushes;
- PR #325 merged the audited Admin control-plane source and additive migration `0056_admin_control_plane.sql` with staged production navigation;
- PR #335 added searchable RBAC account selection plus role/feature-flag mutation confirmations;
- PR #336 added confirmations for high-impact moderation, delivery, sync, Privacy and Knowledge mutations;
- PR #337 added the dedicated filtered/paginated administrative audit viewer and passed exact-head Backend CI #2449;
- Phase 21 backend compatibility source for workout-set semantics v2 is merged on `main` via the #332 workstream.

## Reviewed authority at this checkpoint

### Agent/tooling and CI

The backend repository owns an impact-aware agent layer through `config/agent-backend-graph.json`, `docs/agent/*` and the `agent:*` npm commands. Use that tooling rather than recreating a competing repository map or validation framework.

For pull requests, ordinary Backend CI is protection-ready: documentation-only changes still receive the stable `Backend CI / validate` check context, while expensive audits/build/Admin/test steps remain reserved for non-documentation changes. Specialized PostgreSQL and Account Deletion Receipt workflows remain independent scope-specific gates.

GitHub branch protection itself remains an external repository setting. A green protection-ready workflow is not evidence that protection is enabled; check live repository settings before relying on required-check enforcement.

### Knowledge & Learning

Backend source owns canonical Knowledge persistence/publication, exact-version article/quiz authority, private account-owned learning state, reviewed learning paths and deterministic Coach → Learn recommendation evaluation.

The production mapping registry may remain intentionally empty until approved canonical `findingCode → articleId` mappings exist. Empty mappings are an editorial/product activation state, not missing runtime infrastructure. Runtime/model code must not synthesize article IDs or fallback canonical lessons.

### Admin

The Admin console now has a reviewed source-complete control plane for the currently implemented scope:

- persisted roles and permissions with bootstrap owner/recovery access through server-only `ADMIN_USER_EMAILS`;
- auditable RBAC assignment management with email/display-name account search and direct UUID fallback;
- account suspension and active-session revocation with self/privileged-target protection;
- persisted feature flags;
- moderation, delivery, sync, Privacy and Knowledge mutation surfaces through explicit permission-gated domain actions;
- browser confirmations for role/flag mutations and other reviewed high-impact actions;
- a dedicated `/administration/audit` viewer with bounded server-side filters for actor role, outcome, action, target type/id and request ID plus offset pagination.

The browser → Next.js BFF → backend boundary remains intact. Ordinary authenticated users do not become administrators merely because the control-plane source exists.

**Source completion is not production activation.** Migration `0056_admin_control_plane.sql` being present and CI-validated does not prove it was applied to the production database. A source merge does not prove the production backend was migrated/restarted or the control plane was verified against live production data.

The global Administration sidebar entry remains intentionally staged/off in source. Do not expose it as the normal production navigation path until the production backend rollout, migration and verification have been deliberately completed.

Automatic Vercel Git deployment remains disabled. Admin source deployment is handled through the VPS/GitHub Actions path. An Admin web deployment does not authorize or substitute for backend restart, database migration execution, provider activation, credential changes or destructive production actions.

### Phase 21 workout-set compatibility

The backend source now accepts additive workout-session schema v2 set semantics (`setType` and `supersetId`) while retaining released schema v1 compatibility and avoiding a database migration for this compatibility layer.

Backend source merge is not sufficient release evidence for mobile schema-v2 behavior. Confirm the compatible backend SHA is actually deployed before releasing mobile behavior that depends on v2 semantics.

## Independent external evidence

Phase 14 provider/native/device gates remain separate from source completion:

- Push configured APNs/FCM and physical-device evidence;
- Labs configured storage/model plus physical-device import evidence;
- signed HealthKit/Health Connect evidence;
- remaining Stories device/runtime evidence.

## Next execution order

1. Resolve exact current backend refs/open PRs/CI from GitHub before continuing from this checkpoint.
2. Use the merged #324 agent tooling to classify impact and validation; do not create a competing agent framework.
3. Treat Admin production activation as a deliberate operation distinct from source merge: take a PostgreSQL backup, deploy the intended backend SHA, apply/verify migration `0056`, restart/verify backend runtime, verify Admin write-plane behavior, then activate the global Administration navigation in a small follow-up change.
4. Keep mobile Phase 21 schema-v2 release behind verified deployment of the compatible backend source.
5. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears.
6. Keep Coach → Learn fail closed until approved canonical mappings exist.
7. Continue Phase 14 external evidence only when prerequisites are available.
8. If repository governance requires it, enable branch protection separately and verify the live required-check context rather than assuming CI configuration enabled protection.

## Reference surfaces

- stable backend context: `docs/project-context.md`;
- latest handoff: `docs/handoffs/latest.md`;
- agent operating layer: `docs/agent/README.md`;
- backend authority graph: `config/agent-backend-graph.json`;
- literal API inventory: `docs/api-reference.md`;
- literal schema inventory: `docs/data-model.md`;
- architecture index: `docs/architecture/README.md`;
- cross-repository forward sequencing: mobile `docs/implementation-plan.md`.
