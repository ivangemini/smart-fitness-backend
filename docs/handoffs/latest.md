# Latest Handoff

Updated: 2026-08-22

Exact source, migrations, tests, CI and Git history override prose if stale. **Resolve live refs/open-PR/CI state from Git/GitHub before acting.** Use `../current-status.md` for the last verified mutable checkpoint and `../project-context.md` for stable backend architecture.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- checkpoint observed after #330;
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- Admin v5-v12 #305 is merged;
- #330 disabled automatic Vercel Git deployments and leaves VPS/GitHub Actions as the authoritative Admin source-deploy path;
- #324 (impact-aware backend agent tooling) and #325 (audited Admin write-plane + migration `0056_admin_control_plane.sql`) were open at this checkpoint; re-check GitHub before acting;
- Phase 18 P18-A through P18-H remains closed for reviewed source/CI scope; there is no approved P18-I.

## Permanent Knowledge boundary

Backend source already includes canonical Knowledge persistence/publication, exact-version quizzes, private account-owned learning state, reviewed learning paths and deterministic Coach → Learn rule evaluation.

The production recommendation mapping registry remains allowed to be empty until reviewed canonical mappings exist. Do not fabricate mappings, placeholder UUIDs or model-selected canonical lessons.

## Admin boundary

The merged #305 Admin baseline is read-only operational visibility through the BFF/backend admin gate.

At this checkpoint #325 proposed an expansion to explicit audited write authority. Re-check its current GitHub state before assuming its roles/permissions/account controls/feature flags/write routes are active contracts.

Deployment distinctions:

- Admin source deployment: VPS/GitHub Actions path at this checkpoint;
- Vercel: temporary rollback infrastructure, automatic Git deployments disabled by #330;
- backend restart/migration execution: separate deliberate production operation;
- provider/credential/DNS changes: separate authorization/operation.

## Immediate continuation

1. Resolve exact current GitHub state before continuing this handoff.
2. Do not duplicate #324 agent tooling while that workstream remains active; inspect its exact head/CI first.
3. Keep any #325 migration/control-plane work isolated and require its full exact-head validation set before merge/activation.
4. If #325 is merged, still coordinate PostgreSQL backup and deliberate backend rollout before claiming production write-plane activation.
5. Do not reopen closed Phase 18 slices without a demonstrated defect or new reviewed requirement.
6. Continue Phase 14 provider/native/device evidence only when external prerequisites exist.

## References

- stable baseline: `../project-context.md`;
- current status: `../current-status.md`;
- API inventory: `../api-reference.md`;
- data model: `../data-model.md`;
- architecture index: `../architecture/README.md`.
