# Latest Handoff

Updated: 2026-08-22

Exact source, migrations, tests, CI and production evidence override prose if stale. **Resolve live refs/open-PR/CI state from Git/GitHub before acting.** Use `../current-status.md` for the mutable checkpoint and `../project-context.md` for stable backend architecture.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Admin v5-v12 #305 is merged;
- #324 backend impact-aware agent tooling is merged;
- #325 Admin control-plane + migration `0056_admin_control_plane.sql` is merged as `a3f260aca1089548202eeeee8b96624e931b7efc` and its exact head passed Backend CI #2422, PostgreSQL CI #791 and Account Deletion Receipt CI #699;
- #335/#336/#337 Admin guardrails and audit-viewer follow-ups are merged;
- #330 leaves VPS/GitHub Actions as authoritative Admin deployment; automatic Vercel Git deployment is disabled;
- Phase 21 workout-session schema-v2 dependency #332 is merged as `b5a054e49e795a75f19c16ba85f507396e4598b6`;
- production backend is deployed at `8a2c539ecfbf7842bf37a02491de9f844ec83c81`, a descendant of #325 and #332;
- backend/PostgreSQL health and `/health` HTTP 200 are verified;
- migration `0056` is applied and expected Admin tables/constraints exist;
- Admin session/RBAC, account search, roles, feature flags, audit viewer and ordinary-user 403 gating were verified in production;
- no safe reversible production mutation target existed, so destructive/live write smoke was intentionally not performed;
- #340 Administration navigation activation exact head `4653d6bc105b00b5519e654f533d69b44a19983d` passed Backend CI #2453 and merged to `main` as `75c47a2a8973e41146c98d78cab07baa007f1274`;
- Phase 21 v1/v2 sync compatibility smoke passed;
- Phase 18 P18-A through P18-H remains closed for reviewed source/CI scope.

## Admin activation state

The production control-plane activation gate was cleared before #340. The global `/administration` navigation entry is now present in source on `main`.

Verified pre-activation live evidence includes:

- migration `0056_admin_control_plane.sql` applied;
- Admin schema present;
- authorized Admin session works;
- ordinary user is denied Admin session and representative Admin routes;
- account search works;
- role/permission, feature-flag and audit read paths work;
- no migration/schema/runtime errors observed.

Post-merge public reachability smoke returned HTTP 200 from `https://admin.peptonio.com/` through Caddy. Unauthenticated `GET https://admin.peptonio.com/api/system/health` returned HTTP 401 with `AUTH_REQUIRED`, preserving the fail-closed web boundary.

Those public checks do not establish exact-SHA deployment or authorized navigation visibility. Remaining Admin release evidence is only:

1. confirm the permanent `Admin Production Deploy` completed successfully for exact merge SHA `75c47a2a8973e41146c98d78cab07baa007f1274`;
2. smoke the deployed console with authorized Admin access and confirm the Administration navigation/workspace is visible and usable.

Backend authorization remains authoritative; menu visibility does not grant permissions.

## Phase 21 backend boundary

The backend compatibility gate is closed:

- legacy workout-session schema v1 accepted;
- schema v2 with `setType`/`supersetId` accepted and preserved;
- v1 carrying v2-only semantics rejected;
- unknown `setType` rejected;
- no schema-v2 database migration required.

Do not reopen this source work without a reproduced compatibility defect.

## Knowledge / external boundaries

Coach → Learn production mappings remain fail closed until reviewed canonical mappings exist. Do not fabricate mappings, placeholder UUIDs or model-selected canonical lessons.

Phase 14 configured-provider/native/device evidence remains separate and requires its real prerequisites.

## Immediate continuation

1. Confirm exact-SHA Admin Production Deploy for `75c47a2a8973e41146c98d78cab07baa007f1274` and perform authorized production smoke.
2. If successful, close Admin production completion and synchronize the mobile roadmap/status checkpoint.
3. Keep Phase 21 backend compatibility closed unless a reproduced defect appears.
4. Keep Phase 18 closed unless a demonstrated defect or new reviewed requirement appears.
5. Keep Coach → Learn mappings fail closed until approved canonical mappings exist.
6. Continue Phase 14 provider/native/device evidence only when prerequisites exist.

## References

- stable baseline: `../project-context.md`;
- current status: `../current-status.md`;
- API inventory: `../api-reference.md`;
- data model: `../data-model.md`;
- architecture index: `../architecture/README.md`.
