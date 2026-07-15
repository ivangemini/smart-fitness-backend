# Drizzle Security Upgrade 1.0

## Advisory
- **Package:** `drizzle-orm`
- **Advisory:** GHSA-gpj5-g38j-94v9
- **Issue:** SQL injection via improperly escaped SQL identifiers
- **Affected range:** `< 0.45.2`
- **Fixed version:** `0.45.2`

## Impact assessment
- `drizzle-orm` is a runtime dependency in the backend.
- The app uses Drizzle for schema-driven SQL generation and migrations, so the advisory is relevant to production usage even if the app does not expose user-controlled SQL identifiers directly.
- No schema redesign or code changes were required for this upgrade.

## Compatibility notes
- Upgraded only `drizzle-orm` to the lowest secure compatible version: `0.45.2`.
- No related Drizzle packages required changes.
- Existing schema and migration layout were left unchanged.

## Validation
- Build, lint, tests, and migration/schema checks are expected to be re-run after the upgrade.
- `npm audit --omit=dev` should be used to confirm the high-severity advisory is resolved.
