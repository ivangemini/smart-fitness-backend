# Administration Sidebar Activation

Production control-plane verification completed on 2026-08-22 before global Administration navigation activation.

Verified prerequisites:

- production backend `8a2c539ecfbf7842bf37a02491de9f844ec83c81`;
- migration `0056_admin_control_plane.sql` applied;
- expected Admin tables and constraints present;
- authorized Admin session and RBAC reads succeed;
- account search, roles, feature flags and audit viewer read paths succeed;
- ordinary authenticated user is denied representative Admin reads/writes;
- no migration/schema/runtime errors observed.

A safe reversible production mutation target was not available, so destructive/live write smoke was intentionally not performed. Backend permission checks remain authoritative regardless of sidebar visibility.

## Source activation

PR #340 exact head `4653d6bc105b00b5519e654f533d69b44a19983d` passed Backend CI #2453 and merged to `main` as `75c47a2a8973e41146c98d78cab07baa007f1274`.

That merge adds the global `/administration` navigation entry without changing backend permissions, schemas, migrations, provider configuration or DNS.

## Post-merge public smoke

After the merge:

- `https://admin.peptonio.com/` returned HTTP 200 through Caddy;
- unauthenticated `GET https://admin.peptonio.com/api/system/health` returned HTTP 401 with `AUTH_REQUIRED`.

These checks confirm the live Admin service and fail-closed unauthenticated boundary are reachable. They do not prove the exact #340 merge SHA is the deployed Admin image and do not replace an authorized console smoke.

## Remaining release evidence

Admin production completion requires only:

1. confirm the permanent `Admin Production Deploy` succeeded for exact SHA `75c47a2a8973e41146c98d78cab07baa007f1274`;
2. with authorized Admin access, confirm the deployed global Administration navigation/workspace is visible and usable.
