# CI runner policy

Updated: 2026-08-19

Routine authoritative validation uses the repository-specific dedicated Hermes self-hosted runner class where the required workload is already proven compatible.

## Backend

- `Backend CI`, `Backend PostgreSQL CI`, and `Account Deletion Receipt CI` normally target the repository-unique `hermes-backend-ci` runner label. That label belongs to the same dedicated backend self-hosted runner class previously targeted as `[self-hosted, linux, x64, hermes-backend-ci]`.
- The three permanent workflows have one explicit outage-recovery escape hatch: for a same-repository pull request whose head branch starts with `ci/hosted-fallback-`, the existing authoritative job runs on `ubuntu-latest` instead of Hermes. No second copy of the gate is created and ordinary branches/main continue to target Hermes.
- A `ci/hosted-fallback-*` branch is allowed only after a demonstrated Hermes outage/incompatibility prevents authoritative jobs from starting or completing reliably. It is not a convenience/cost-avoidance path and must be called out in the pull request.
- The existing same-repository PR guard remains in force, so fork pull requests cannot use the recovery routing.
- `Backend CI` provides lint, formatting, build, admin-console typecheck/build, production-config validation, staging-topology validation, and the full Vitest regression suite.
- `Backend PostgreSQL CI` remains path-bounded to database, schema, repository, sync, Social runtime, PostgreSQL test, migration, dependency, or workflow changes.
- The PostgreSQL service container keeps its ephemeral database directory on a bounded `768m` tmpfs. This prevents high-churn migration/integration suites from exhausting the persistent disk of the self-hosted runner while preserving the same PostgreSQL 16 service, migrations and authoritative test coverage. The tmpfs is scoped only to the job-owned service container; do not replace it with destructive host-wide Docker/cache pruning.
- `Account Deletion Receipt CI` remains path-bounded to receipt-specific, migration, dependency, or its workflow changes.
- Backend and mobile use separate repository-scoped runner registrations and separate custom labels. Do not target backend workflows at the mobile-only `hermes-mobile-ci` label.
- All routine workflows keep `cancel-in-progress` so obsolete runs for the same pull request/ref do not consume runner capacity.
- Documentation-only changes do not run routine Backend CI.
- Merge-generated `main` pushes remain skipped by the existing workflow condition so an already validated pull request is not immediately re-run after merge.

## Compatibility evidence

The backend repository has already executed authoritative self-hosted validation successfully on runner `hermes-backend-ci-01` with labels `[self-hosted, linux, x64, hermes-backend-ci]`. Backend CI run `31082559233` on commit `053a037ae2dff3b9f62afdf2e3d71fae3e206c5b` completed successfully on that runner, including PostgreSQL service-container initialization, migrations, Social/PostgreSQL validation, sync correctness, the full regression suite, and production-startup health verification.

On 2026-08-19, Backend PostgreSQL CI run `32273247510` reached the Social PostgreSQL suite after migrations, idempotency/schema validation and preceding PostgreSQL suites had passed, then the self-hosted runner reported only 91 MB free and PostgreSQL failed with `No space left on device`. The bounded service-container tmpfs is the repository-owned mitigation for that demonstrated runner-disk failure mode; it does not relax or skip any validation.

The same incident was followed by Backend CI run `32273247391` completing as failed while its archived job log was unavailable through GitHub, and then all remaining backend jobs stayed queued with no backend job running. That is sufficient evidence to use the explicit hosted-recovery path while the Hermes runner is unavailable; it is not evidence that the application code itself failed.

The mobile repository uses its own repo-scoped Hermes runner and mobile-specific label. Sharing a physical Hermes host does not make repository-scoped GitHub runner registrations interchangeable.

## Recovery procedure

When Hermes is demonstrably unavailable:

1. preserve the normal workflows and test coverage;
2. create/rebuild the affected change on a same-repository branch beginning `ci/hosted-fallback-`;
3. let the same permanent workflow/job names validate that exact head on `ubuntu-latest`;
4. record why the recovery route was used in the PR;
5. merge only the exact validated head under normal review/branch-protection rules;
6. return subsequent ordinary branches to the default Hermes route automatically by using their normal branch names.

Do not create per-task temporary workflow files, skip suites, weaken path filters, or silently change all CI to hosted runners.

## Staging provider smoke

`Coach Model Staging Smoke` remains manual and GitHub-hosted for now. It is an infrequent environment/secret-backed provider check rather than routine pull-request validation. Changing its trust/runtime boundary requires a separate review.

## Cost control

The private backend consumes GitHub-hosted Actions minutes. Keep routine validation on Hermes, preserve path filters and `cancel-in-progress`, avoid duplicate focused suites already covered by the full regression run, and use `ci/hosted-fallback-*` only for demonstrated runner recovery.

The mobile repository follows its own focused runner policy and should likewise avoid duplicate hosted copies of the authoritative gate.
