# Smart Fitness Backend Current Status

Updated: 2026-08-22

This is the short mutable backend checkpoint. **Live Git/GitHub, migrations, tests and production evidence override this prose if it becomes stale.** Stable architecture belongs in `docs/project-context.md`; restart state belongs in `docs/handoffs/latest.md`.

## Current checkpoint

Repository: `ivangemini/smart-fitness-backend`.

- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Admin v5-v12 #305 is merged;
- #324 backend impact-aware agent tooling is merged;
- #330 disabled automatic Vercel Git deployments; VPS/GitHub Actions is the authoritative Admin source-deploy path;
- #333 makes `Backend CI / validate` protection-ready;
- Admin control-plane #325 is merged as `a3f260aca1089548202eeeee8b96624e931b7efc`;
- #325 exact head `621efecbe5a62a3a8873e005ead65ffd49f5641c` passed Backend CI #2422, Backend PostgreSQL CI #791 and Account Deletion Receipt CI #699;
- #335/#336/#337 RBAC guardrails, high-impact confirmations and filtered audit viewer are merged;
- Phase 21 sync-v2 dependency #332 is merged as `b5a054e49e795a75f19c16ba85f507396e4598b6`;
- Administration navigation activation #340 exact head `4653d6bc105b00b5519e654f533d69b44a19983d` passed Backend CI #2453 and merged as `75c47a2a8973e41146c98d78cab07baa007f1274`;
- Admin session-v2 repair #342 passed Backend CI #2458 and merged as `62cb9846b3ba644b8f5e2a7ffcc520d7bfc9058c`;
- browser-login session-v2 repair #343 passed Backend CI #2461 and merged as `5a2ff9bb0bb006522576ff2eb3c588bf3d08fd50`.

## Production backend checkpoint

Production backend is deployed at exact SHA `62cb9846b3ba644b8f5e2a7ffcc520d7bfc9058c`.

Verified production evidence:

- backend healthy;
- PostgreSQL healthy;
- `https://api.peptonio.com/health` returned HTTP 200;
- normal startup migration step completed successfully;
- migration `0056_admin_control_plane.sql` is applied;
- expected Admin tables exist: `admin_role_assignments`, `admin_audit_events`, `admin_account_controls`, `admin_feature_flags`;
- expected Admin PK/FK/CHECK/index constraints were verified;
- authorized `GET /v1/admin/session` returns schema v2 with resolved `owner / bootstrap` principal and permissions;
- ordinary-user 403 gating for Admin session/audit/representative mutation routes was verified before the session-v2 follow-up and no permission weakening was introduced;
- account search returned 200 and production results;
- roles, feature flags and audit read paths returned 200 under authorized Admin access;
- no safe reversible production mutation target was available, so write/audit mutation smoke remains intentionally unexecuted rather than simulated;
- no migration/schema/runtime errors were reported.

## Admin control-plane production state

**Admin production activation is closed and production-active.**

Current deployed Admin-console source is exact SHA `5a2ff9bb0bb006522576ff2eb3c588bf3d08fd50`; the Admin container was reported running/healthy and `admin.peptonio.com/login` returned HTTP 200.

Final browser evidence after the session-v2 backend and login-BFF repairs:

- authorized browser login works;
- HttpOnly browser session persists across the protected console flow;
- global `Администрирование` navigation is visible;
- `/administration` opens successfully;
- `/administration/audit` opens successfully;
- ordinary refresh preserves authorization;
- direct navigation to `/administration` in the same authenticated browser context preserves authorization;
- browser JavaScript exceptions: 0;
- recent backend/Admin-console logs contained no new `error|exception|failed|FATAL|panic` entries during the final smoke.

The two activation defects and their fixes were:

1. backend `/v1/admin/session` returned legacy schema v1 while the Administration root consumed permissions from schema v2; #342 changed the route to return the resolved Admin principal (`role`, `permissions`, `source`) under schema v2;
2. Admin login BFF still validated only schema v1 / hardcoded `role: admin`, causing valid v2 sessions to be revoked before cookies were written; #343 aligned the login validator with the v2 RBAC-aware contract while preserving fail-closed behavior.

Reviewed control-plane authority includes persisted roles/permissions with bootstrap owner recovery, account controls, persisted feature flags, protected high-impact actions, filtered audit viewing and browser → Next.js BFF → backend authorization. Backend authorization remains authoritative; navigation visibility never grants permissions.

Automatic Vercel Git deployment remains disabled. Admin source deployment uses the permanent exact-SHA VPS/GitHub-Actions path.

## Phase 21 backend compatibility

Production compatibility is verified:

- workout-session schema v1 accepted;
- schema v2 `setType`/`supersetId` accepted and preserved;
- v1 envelopes carrying v2-only semantics rejected;
- unknown `setType` rejected;
- no schema-v2 database migration required.

Do not reopen this source work without a reproduced compatibility defect.

## Knowledge & external evidence

Phase 18 P18-A through P18-H remains source/CI-complete. Coach → Learn mappings remain fail closed until approved canonical `findingCode → articleId` mappings exist.

Phase 14 provider/native/device evidence remains separate:

- configured APNs/FCM plus physical-device push evidence;
- configured Labs storage/model plus device import evidence;
- signed HealthKit/Health Connect evidence;
- remaining Stories device/runtime evidence.

## Next execution order

1. Keep Admin production activation closed unless a reproduced production defect appears.
2. Keep Phase 21 backend compatibility closed unless a reproduced defect appears.
3. Keep Phase 18 closed unless a demonstrated defect or newly reviewed requirement appears.
4. Keep Coach → Learn fail closed until approved canonical mappings exist.
5. Continue Phase 14 external evidence only when prerequisites exist.
6. Verify branch protection separately if governance requires it; CI configuration alone does not prove repository protection settings.

## Reference surfaces

- stable backend context: `docs/project-context.md`;
- latest handoff: `docs/handoffs/latest.md`;
- agent operating layer: `docs/agent/README.md`;
- backend authority graph: `config/agent-backend-graph.json`;
- API inventory: `docs/api-reference.md`;
- data model: `docs/data-model.md`;
- architecture index: `docs/architecture/README.md`;
- cross-repository forward sequencing: mobile `docs/implementation-plan.md`.
