# CI runner policy

Updated: 2026-08-11

Routine authoritative validation uses the dedicated Hermes self-hosted runner class where the required workload is already proven compatible.

## Backend

- `Backend CI` runs on `[self-hosted, linux, x64, hermes-mobile-ci]` for non-documentation code changes and provides lint, formatting, build, production-config validation, and the full Vitest regression suite.
- `Backend PostgreSQL CI` uses the same Hermes runner and remains path-bounded to database, schema, repository, sync, Social runtime, PostgreSQL test, migration, or dependency changes.
- `Account Deletion Receipt CI` uses the same Hermes runner and remains path-bounded to receipt-specific, migration, or dependency changes.
- All routine workflows keep `cancel-in-progress` so obsolete runs for the same pull request/ref do not consume runner capacity.
- Documentation-only changes do not run routine Backend CI.
- Merge-generated `main` pushes remain skipped by the existing workflow condition so an already validated pull request is not immediately re-run after merge.

## Compatibility evidence

The `hermes-mobile-ci` runner class already executes Smart Fitness release-gate and adversarial workloads. It supports Node/npm validation and Docker service containers. The 2026-08-09 scheduled adversarial run successfully initialized its PostgreSQL service container; the backend job later failed while checking out the private backend repository, not because of Docker or runner incompatibility.

Routine CI must not be moved back to `ubuntu-latest` merely for convenience. A hosted-runner fallback requires a demonstrated Hermes outage or incompatibility and should be bounded to the affected workflow rather than duplicating the full gate.

## Staging provider smoke

`Coach Model Staging Smoke` remains manual and GitHub-hosted for now. It is an infrequent environment/secret-backed provider check rather than routine pull-request validation. Changing its trust/runtime boundary requires a separate review.

## Cost control

The private backend consumes GitHub-hosted Actions minutes. Keep routine validation on Hermes, preserve path filters and `cancel-in-progress`, avoid duplicate focused suites already covered by the full regression run, and do not add a new always-on workflow when an existing bounded workflow can own the check.

The mobile repository follows its own focused runner policy and should likewise avoid duplicate hosted copies of the authoritative gate.