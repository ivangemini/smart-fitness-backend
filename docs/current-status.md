# Smart Fitness Backend Current Status

Updated: 2026-08-22

This file is the short mutable backend checkpoint. **Live branch/commit/PR/CI truth must be read from Git/GitHub, not copied from this file.** Exact source, migrations, tests, CI and Git history override it if stale. Stable backend architecture belongs in `docs/project-context.md`; restart state belongs in `docs/handoffs/latest.md`.

## Current checkpoint

Repository: `ivangemini/smart-fitness-backend`.

- routine CI class: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Phase 18 P18-A through P18-H remains source/CI-complete for reviewed scope;
- Admin v5-v12 #305 is merged;
- #330 disabled automatic Vercel Git deployments for Admin; VPS/GitHub Actions remains the authoritative Admin source-deploy path;
- #324 established the backend impact-aware agent tooling, authority graph and permanent Agent navigation integrity gate;
- #333 makes `Backend CI / validate` protection-ready while preserving docs-only and full-validation paths;
- Admin control-plane #325 is merged as `a3f260aca1089548202eeeee8b96624e931b7efc`;
- #325 exact PR head `621efecbe5a62a3a8873e005ead65ffd49f5641c` passed Backend CI #2422, Backend PostgreSQL CI #791 and Account Deletion Receipt CI #699;
- #335 added searchable RBAC account selection plus role/feature-flag mutation confirmations;
- #336 added confirmations for high-impact moderation, delivery, sync, Privacy and Knowledge mutations;
- #337 added the dedicated filtered/paginated administrative audit viewer;
- Phase 21 backend workout-session schema-v2 compatibility is merged through #332 as `b5a054e49e795a75f19c16ba85f507396e4598b6`.

### Production backend checkpoint

Production backend was deliberately deployed from `main` at `8a2c539ecfbf7842bf37a02491de9f844ec83c81`.

Verified ancestry:

- #325 merge `a3f260aca1089548202eeeee8b96624e931b7efc` is an ancestor of deployed `8a2c539...`;
- #332 merge `b5a054e49e795a75f19c16ba85f507396e4598b6` is an ancestor of deployed `8a2c539...`.

Reported production evidence:

- backend container healthy;
- PostgreSQL healthy;
- `https://api.peptonio.com/health` returned HTTP 200;
- standard startup migration step completed successfully with no reported errors;
- bounded workout-session compatibility smoke passed for legacy schema v1 and additive schema v2;
- schema v2 with `setType: warmup` and `supersetId` was accepted/preserved;
- v1 carrying v2-only fields was rejected;
- unknown `setType` was rejected.

This closes the Phase 21 backend compatibility gate. It also proves that deployed backend source includes the Admin control-plane migration/source ancestry. Explicit Admin migration-state and live write-plane verification remain separate activation evidence before global Administration navigation is exposed.

## Reviewed authority at this checkpoint

### Agent/tooling and CI

The backend repository owns an impact-aware agent layer through `config/agent-backend-graph.json`, `docs/agent/*` and the `agent:*` npm commands. Use that tooling rather than recreating a competing repository map or validation framework.

For pull requests, ordinary Backend CI is protection-ready: documentation-only changes still receive the stable `Backend CI / validate` context, while expensive audits/build/Admin/test steps remain reserved for non-documentation changes. Specialized PostgreSQL and Account Deletion Receipt workflows remain independent scope-specific gates.

GitHub branch protection itself remains an external repository setting. A green protection-ready workflow is not evidence that protection is enabled; check live repository settings before relying on required-check enforcement.

### Knowledge & Learning

Backend source owns canonical Knowledge persistence/publication, exact-version article/quiz authority, private account-owned learning state, reviewed learning paths and deterministic Coach → Learn recommendation evaluation.

The production mapping registry may remain intentionally empty until approved canonical `findingCode → articleId` mappings exist. Empty mappings are an editorial/product activation state, not missing runtime infrastructure. Runtime/model code must not synthesize article IDs or fallback canonical lessons.

### Admin

The Admin console has a reviewed source-complete control plane for the currently implemented scope:

- persisted roles and permissions with bootstrap owner/recovery access through server-only `ADMIN_USER_EMAILS`;
- auditable RBAC assignment management with email/display-name search and UUID fallback;
- account suspension and active-session revocation with self/privileged-target protection;
- persisted feature flags;
- moderation, delivery, sync, Privacy and Knowledge mutation surfaces through explicit permission-gated domain actions;
- browser confirmations for role/flag mutations and other reviewed high-impact actions;
- dedicated `/administration/audit` viewer with bounded server-side filters and pagination.

The browser → Next.js BFF → backend boundary remains intact. Ordinary authenticated users do not become administrators merely because the control-plane source exists.

The global Administration sidebar entry remains intentionally staged/off. Do not expose it as normal production navigation until live production control-plane verification is explicitly recorded.

Remaining Admin activation evidence:

1. explicitly confirm production migration state for `0056_admin_control_plane.sql` if required beyond the successful normal migration-step evidence;
2. verify representative live RBAC/account-control/feature-flag/audit and protected-target behavior with authorized Admin credentials;
3. only then activate global Administration navigation in a small follow-up change and deploy through the existing Admin VPS/GitHub-Actions path.

Automatic Vercel Git deployment remains disabled. Admin source deployment through VPS/GitHub Actions does not authorize provider/credential/DNS changes or destructive production actions.

### Phase 21 workout-set compatibility

Production backend compatibility is verified. Released schema v1 remains accepted; additive schema v2 set semantics (`setType`, `supersetId`) are accepted/preserved; malformed cross-version semantics fail closed. This compatibility layer requires no database migration.

## Independent external evidence

Phase 14 provider/native/device gates remain separate from source completion:

- Push configured APNs/FCM and physical-device evidence;
- Labs configured storage/model plus physical-device import evidence;
- signed HealthKit/Health Connect evidence;
- remaining Stories device/runtime evidence.

## Next execution order

1. Resolve exact current backend refs/open PRs/CI before acting.
2. Use merged #324 agent tooling to classify impact and validation; do not create a competing agent framework.
3. Verify live Admin control-plane behavior and migration state; only after it passes, activate staged Administration navigation in a small follow-up.
4. Keep Phase 21 backend compatibility closed unless a reproduced defect appears.
5. Keep P18-A through P18-H closed unless a reproduced defect or newly reviewed requirement appears.
6. Keep Coach → Learn fail closed until approved canonical mappings exist.
7. Continue Phase 14 external evidence only when prerequisites are available.
8. If repository governance requires it, enable/verify branch protection separately rather than assuming CI configuration changed repository settings.

## Reference surfaces

- stable backend context: `docs/project-context.md`;
- latest handoff: `docs/handoffs/latest.md`;
- agent operating layer: `docs/agent/README.md`;
- backend authority graph: `config/agent-backend-graph.json`;
- literal API inventory: `docs/api-reference.md`;
- literal schema inventory: `docs/data-model.md`;
- architecture index: `docs/architecture/README.md`;
- cross-repository forward sequencing: mobile `docs/implementation-plan.md`.
