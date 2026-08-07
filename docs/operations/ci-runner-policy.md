# CI runner policy

Updated: 2026-08-08

Routine pull-request validation must not depend on the Hermes self-hosted runner.

## Backend

- `Backend CI` runs on `ubuntu-latest` for non-documentation code changes and provides lint, formatting, build, production-config validation, and the full Vitest regression suite.
- `Backend PostgreSQL CI` runs only when database, schema, repository, sync, Social runtime, PostgreSQL test, migration, or dependency paths change.
- `Account Deletion Receipt CI` runs only for receipt-specific, migration, or dependency paths.
- All routine workflows cancel obsolete runs for the same pull request/ref.
- Documentation-only changes do not consume routine backend CI minutes.

## Hermes

Hermes remains appropriate for infrequent scheduled/manual heavy evidence such as adversarial validation and release gates after its runner registration is restored. It is not a prerequisite for ordinary pull-request development.

## Cost control

The private backend consumes GitHub-hosted Actions minutes. Keep path filters and `cancel-in-progress` in place, avoid duplicate focused suites that are already covered by the full regression run, and do not add a new always-on workflow when an existing bounded workflow can own the check.

The public mobile repository may use GitHub-hosted Linux runners for routine CI without consuming the private-repository Actions allowance.
