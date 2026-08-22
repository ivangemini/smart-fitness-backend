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
- #340 Administration navigation activation merged as `75c47a2a8973e41146c98d78cab07baa007f1274` after Backend CI #2453;
- #342 Admin session-v2 repair passed Backend CI #2458 and merged as `62cb9846b3ba644b8f5e2a7ffcc520d7bfc9058c`;
- #343 browser-login session-v2 repair passed Backend CI #2461 and merged as `5a2ff9bb0bb006522576ff2eb3c588bf3d08fd50`;
- production backend is deployed at exact SHA `62cb9846b3ba644b8f5e2a7ffcc520d7bfc9058c`;
- production Admin-console is deployed at exact SHA `5a2ff9bb0bb006522576ff2eb3c588bf3d08fd50`;
- backend/PostgreSQL health and `/health` HTTP 200 are verified;
- migration `0056` is applied and expected Admin tables/constraints exist;
- Admin session schema v2 resolves `owner / bootstrap` with permissions in production;
- account search, roles, feature flags, audit read paths and ordinary-user 403 gating were verified;
- no safe reversible production mutation target existed, so live write/audit mutation smoke was intentionally not performed;
- final authorized browser smoke passed for login, global Administration navigation, `/administration`, `/administration/audit`, refresh persistence and direct-navigation persistence with 0 browser JS exceptions;
- Phase 21 v1/v2 sync compatibility smoke passed;
- Phase 18 P18-A through P18-H remains closed for reviewed source/CI scope.

## Admin activation state

**Admin production activation is closed.**

Production evidence is now complete for the reviewed activation gate:

- migration `0056_admin_control_plane.sql` applied;
- expected Admin schema present;
- backend exact SHA `62cb9846b3ba644b8f5e2a7ffcc520d7bfc9058c` healthy;
- Admin-console exact SHA `5a2ff9bb0bb006522576ff2eb3c588bf3d08fd50` healthy;
- authorized Admin session uses schema v2 with resolved `role`, `permissions` and `source`;
- ordinary-user Admin access denial was verified;
- account search, role/permission, feature-flag and audit read paths work;
- global `Администрирование` navigation is visible under authorized browser access;
- `/administration` works;
- `/administration/audit` works;
- refresh and direct-navigation preserve the authenticated session;
- browser JavaScript exceptions: 0;
- recent backend/Admin-console logs had no new `error|exception|failed|FATAL|panic` entries during final smoke.

Two production defects were found and closed during activation:

1. the backend Admin session route still returned legacy schema v1 while the root Administration UI consumed schema-v2 permissions; #342 aligned the backend response with the resolved RBAC principal;
2. the Admin login BFF still accepted only schema v1 / hardcoded `role: admin`, which revoked valid v2 sessions before cookies were written; #343 aligned login validation with schema v2 while remaining fail closed.

Do not reopen Admin activation unless a reproduced production defect appears. Backend authorization remains authoritative; menu visibility does not grant permissions.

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

1. Keep Admin production activation closed unless a reproduced defect appears.
2. Keep Phase 21 backend compatibility closed unless a reproduced defect appears.
3. Keep Phase 18 closed unless a demonstrated defect or new reviewed requirement appears.
4. Keep Coach → Learn mappings fail closed until approved canonical mappings exist.
5. Continue Phase 14 provider/native/device evidence only when prerequisites are actually present.

## References

- stable baseline: `../project-context.md`;
- current status: `../current-status.md`;
- API inventory: `../api-reference.md`;
- data model: `../data-model.md`;
- architecture index: `../architecture/README.md`.
