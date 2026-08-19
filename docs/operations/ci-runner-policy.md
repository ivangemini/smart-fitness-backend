# CI runner policy

Updated: 2026-08-19

Routine authoritative validation uses the repository-specific dedicated Hermes self-hosted runner class where the required workload is already proven compatible.

## Backend

- `Backend CI` runs on `[self-hosted, linux, x64, hermes-backend-ci]` for non-documentation code changes and provides lint, formatting, build, production-config validation, and the full Vitest regression suite.
- `Backend PostgreSQL CI` uses the same backend Hermes runner and remains path-bounded to database, schema, repository, sync, Social runtime, PostgreSQL test, migration, or dependency changes.
- The PostgreSQL service container keeps its ephemeral database directory on a bounded `768m` tmpfs. This prevents high-churn migration/integration suites from exhausting the persistent disk of the self-hosted runner while preserving the same PostgreSQL 16 service, migrations and authoritative test coverage. The tmpfs is scoped only to the job-owned service container; do not replace it with destructive host-wide Docker/cache pruning.
- `Account Deletion Receipt CI` uses the same backend Hermes runner and remains path-bounded to receipt-specific, migration, or dependency changes.
- Backend and mobile use separate repository-scoped runner registrations and separate custom labels. Do not target backend workflows at the mobile-only `hermes-mobile-ci` label.
- All routine workflows keep `cancel-in-progress` so obsolete runs for the same pull request/ref do not consume runner capacity.
- Documentation-only changes do not run routine Backend CI.
- Merge-generated `main` pushes remain skipped by the existing workflow condition so an already validated pull request is not immediately re-run after merge.

## Compatibility evidence

The backend repository has already executed authoritative self-hosted validation successfully on runner `hermes-backend-ci-01` with labels `[self-hosted, linux, x64, hermes-backend-ci]`. Backend CI run `31082559233` on commit `053a037ae2dff3b9f62afdf2e3d71fae3e206c5b` completed successfully on that runner, including PostgreSQL service-container initialization, migrations, Social/PostgreSQL validation, sync correctness, the full regression suite, and production-startup health verification.

On 2026-08-19, Backend PostgreSQL CI run `32273247510` reached the Social PostgreSQL suite after migrations, idempotency/schema validation and preceding PostgreSQL suites had passed, then the self-hosted runner reported only 91 MB free and PostgreSQL failed with `No space left on device`. The bounded service-container tmpfs is the repository-owned mitigation for that demonstrated runner-disk failure mode; it does not relax or skip any validation.

The mobile repository uses its own repo-scoped Hermes runner and mobile-specific label. Sharing a physical Hermes host does not make repository-scoped GitHub runner registrations interchangeable.

Routine CI must not be moved back to `ubuntu-latest` merely for convenience. A hosted-runner fallback requires a demonstrated Hermes outage or incompatibility and should be bounded to the affected workflow rather than duplicating the full gate.

## Staging provider smoke

`Coach Model Staging Smoke` remains manual and GitHub-hosted for now. It is an infrequent environment/secret-backed provider check rather than routine pull-request validation. Changing its trust/runtime boundary requires a separate review.

## Cost control

The private backend consumes GitHub-hosted Actions minutes. Keep routine validation on Hermes, preserve path filters and `cancel-in-progress`, avoid duplicate focused suites already covered by the full regression run, and do not add a new always-on workflow when an existing bounded workflow can own the check.

The mobile repository follows its own focused runner policy and should likewise avoid duplicate hosted copies of the authoritative gate.
