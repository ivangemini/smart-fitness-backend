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
- Administration navigation activation #340 exact head `4653d6bc105b00b5519e654f533d69b44a19983d` passed Backend CI #2453 and merged to `main` as `75c47a2a8973e41146c98d78cab07baa007f1274`.

## Production backend checkpoint

Production backend was deliberately deployed from `main` at `8a2c539ecfbf7842bf37a02491de9f844ec83c81`.

Verified production evidence:

- deployed SHA is a descendant of both Admin #325 and Phase 21 #332;
- backend healthy;
- PostgreSQL healthy;
- `https://api.peptonio.com/health` returned HTTP 200;
- normal startup migration step completed successfully;
- migration `0056_admin_control_plane.sql` is applied;
- expected Admin tables exist: `admin_role_assignments`, `admin_audit_events`, `admin_account_controls`, `admin_feature_flags`;
- expected Admin PK/FK/CHECK/index constraints were verified;
- Admin session/RBAC route returned 200 for authorized Admin access;
- ordinary user received 403 from `GET /v1/admin/session`;
- account search returned 200 and production results;
- `GET /v1/admin/roles`, `GET /v1/admin/feature-flags` and `GET /v1/admin/audit` returned 200;
- ordinary user received 403 for audit and representative Admin mutation routes;
- no safe reversible production mutation target was available, so write/audit mutation smoke remains intentionally unexecuted;
- no migration/schema/runtime errors were reported.

This evidence cleared the production activation gate for global Administration navigation before #340 merged.

## Admin control-plane state

Reviewed control-plane authority includes:

- persisted roles/permissions with bootstrap owner recovery through server-only `ADMIN_USER_EMAILS`;
- auditable RBAC assignment management with email/display-name search and UUID fallback;
- account suspension and session revocation with self/privileged-target protection;
- persisted feature flags;
- moderation, delivery, sync, Privacy and Knowledge mutation surfaces through permission-gated actions;
- explicit browser confirmations for reviewed high-impact actions;
- filtered/paginated `/administration/audit` viewer;
- browser → Next.js BFF → backend boundary with server-side authorization.

Global `/administration` navigation is source-activated on `main` by #340 / `75c47a2a8973e41146c98d78cab07baa007f1274`. Backend authorization remains authoritative; menu visibility does not grant permissions.

A public production reachability smoke after that merge returned HTTP 200 from `https://admin.peptonio.com/` through Caddy, while unauthenticated `GET https://admin.peptonio.com/api/system/health` returned HTTP 401 with `AUTH_REQUIRED`. This confirms the live Admin service and fail-closed unauthenticated boundary are reachable, but it does **not** by itself prove that the exact #340 merge SHA was deployed or that an authorized production session sees the new navigation entry.

Automatic Vercel Git deployment remains disabled. Admin source deployment uses the permanent exact-SHA VPS/GitHub-Actions path. Remaining Admin production-completion evidence is therefore limited to:

1. confirm the `Admin Production Deploy` run used exact merge SHA `75c47a2a8973e41146c98d78cab07baa007f1274` and succeeded;
2. perform an authorized `admin.peptonio.com` smoke confirming the Administration navigation/workspace after that deployment.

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

1. Confirm exact-SHA `Admin Production Deploy` for `75c47a2a8973e41146c98d78cab07baa007f1274` and perform the authorized production console smoke.
2. If that passes, mark Admin production completion closed and synchronize the mobile roadmap/status checkpoint.
3. Keep Phase 21 backend compatibility closed unless a reproduced defect appears.
4. Keep Phase 18 closed unless a demonstrated defect or newly reviewed requirement appears.
5. Keep Coach → Learn fail closed until approved canonical mappings exist.
6. Continue Phase 14 external evidence only when prerequisites exist.
7. Verify branch protection separately if governance requires it; CI configuration alone does not prove repository protection settings.

## Reference surfaces

- stable backend context: `docs/project-context.md`;
- latest handoff: `docs/handoffs/latest.md`;
- agent operating layer: `docs/agent/README.md`;
- backend authority graph: `config/agent-backend-graph.json`;
- API inventory: `docs/api-reference.md`;
- data model: `docs/data-model.md`;
- architecture index: `docs/architecture/README.md`;
- cross-repository forward sequencing: mobile `docs/implementation-plan.md`.
