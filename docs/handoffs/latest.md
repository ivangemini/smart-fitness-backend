# Latest Handoff

Updated: 2026-08-22

Exact source, migrations, tests, CI and Git history override prose if stale. **Resolve live refs/open-PR/CI state from Git/GitHub before acting.** Use `../current-status.md` for the mutable checkpoint and `../project-context.md` for stable backend architecture.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Admin v5-v12 #305 is merged;
- #330 disabled automatic Vercel Git deployments and leaves VPS/GitHub Actions as the authoritative Admin source-deploy path;
- #324 backend impact-aware agent tooling is merged;
- #325 audited Admin write-plane + migration `0056_admin_control_plane.sql` is merged as `a3f260aca1089548202eeeee8b96624e931b7efc`;
- #325 exact PR head `621efecbe5a62a3a8873e005ead65ffd49f5641c` passed Backend CI #2422, PostgreSQL CI #791 and Account Deletion Receipt CI #699;
- #335/#336/#337 Admin guardrails/audit-viewer follow-ups are merged;
- Phase 21 workout-session schema-v2 dependency #332 is merged as `b5a054e49e795a75f19c16ba85f507396e4598b6`;
- production backend is deployed from `main` at `8a2c539ecfbf7842bf37a02491de9f844ec83c81`;
- deployed `8a2c539...` is a descendant of both #325 and #332;
- production backend and PostgreSQL were reported healthy, `/health` returned HTTP 200, and the standard migration step completed successfully;
- bounded workout-session v1/v2 compatibility smoke passed;
- Phase 18 P18-A through P18-H remains closed for reviewed source/CI scope; there is no approved P18-I.

## Permanent Knowledge boundary

Backend source includes canonical Knowledge persistence/publication, exact-version quizzes, private account-owned learning state, reviewed learning paths and deterministic Coach → Learn rule evaluation.

The production recommendation mapping registry may remain empty until reviewed canonical mappings exist. Do not fabricate mappings, placeholder UUIDs or model-selected canonical lessons.

## Admin boundary

The Admin control-plane source is complete for the currently reviewed scope and is present in the deployed backend ancestry. This includes persisted RBAC/permissions, account controls, feature flags, audited domain mutations, high-impact confirmations and the filtered audit viewer.

The global Administration navigation remains intentionally staged/off until live production verification is recorded.

Before activating navigation:

1. explicitly confirm production migration state for `0056_admin_control_plane.sql` if the successful normal migration-step evidence is not considered sufficient;
2. verify representative live RBAC/account controls, privileged-target protections, feature flags and audit behavior under authorized Admin credentials;
3. activate the global Administration navigation only after those checks pass;
4. deploy that small Admin UI change through the existing VPS/GitHub-Actions path.

Deployment distinctions:

- Admin source deployment: VPS/GitHub Actions;
- Vercel: temporary rollback infrastructure, automatic Git deployments disabled;
- backend restart/migration execution: separate production evidence;
- provider/credential/DNS changes: separate authorization/operation.

## Phase 21 backend boundary

The backend compatibility gate is closed for the deployed source:

- legacy workout-session schema v1 accepted;
- schema v2 with `setType`/`supersetId` accepted and preserved;
- v1 carrying v2-only semantics rejected;
- unknown `setType` rejected;
- no schema-v2 database migration required.

Do not reopen this source work without a reproduced compatibility defect.

## Immediate continuation

1. Resolve exact current GitHub state before acting.
2. Use merged #324 agent tooling for impact/validation; do not recreate it.
3. Verify live Admin control-plane/migration state; only then activate staged Administration navigation.
4. Keep Phase 21 backend compatibility closed unless a reproduced defect appears.
5. Keep Phase 18 closed unless a demonstrated defect or new reviewed requirement appears.
6. Keep Coach → Learn mappings fail closed until reviewed canonical mappings exist.
7. Continue Phase 14 provider/native/device evidence only when external prerequisites exist.

## References

- stable baseline: `../project-context.md`;
- current status: `../current-status.md`;
- API inventory: `../api-reference.md`;
- data model: `../data-model.md`;
- architecture index: `../architecture/README.md`.
