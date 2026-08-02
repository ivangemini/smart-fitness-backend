# Social Media Worker Operations

## Status and authorization boundary

This runbook documents source-prepared worker operation. It does not authorize deployment, scheduling, environment activation, provider configuration, migration execution outside CI, public media uploads, or production feature enablement.

All examples remain disabled until an authorized operator:

1. selects an exact green backend SHA;
2. configures the approved environment and secret store;
3. provisions required storage and delivery infrastructure;
4. deploys and migrates the backend through the approved release process;
5. validates `npm run social:media-worker-readiness`;
6. creates `/etc/smart-fitness/workers.enabled`;
7. explicitly installs and enables selected units or timers.

Provider credentials and the product feature flag do not schedule workers. Worker scheduling and product capability enablement are separate explicit actions.

## Process inventory

| Process             | Required readiness                   | Domain retry owner                                    | Lease and heartbeat                      |
| ------------------- | ------------------------------------ | ----------------------------------------------------- | ---------------------------------------- |
| Cleanup             | private storage + immutable delivery | persisted cleanup claim replay                        | existing bounded lease; no new heartbeat |
| Delivery process    | private storage + immutable delivery | claim release and later replay                        | existing bounded lease; no new heartbeat |
| Delivery recovery   | private storage + immutable delivery | exact expired-claim recovery CAS                      | no new worker lease                      |
| Moderation process  | private storage + classifier + OCR   | bounded provider runner, then terminal domain result  | existing bounded lease; no new heartbeat |
| Moderation recovery | private storage + classifier + OCR   | exact expired-claim recovery CAS                      | no new worker lease                      |
| Upload expiry       | private storage                      | idempotent delete followed by exact state-version CAS | no worker lease                          |

The current moderation lease is bounded from 30 seconds to 15 minutes and defaults to 5 minutes. Provider attempts are already bounded to at most three attempts and at most 30 seconds per provider call. Normalization and media-size limits are also bounded. This source phase therefore does not add a heartbeat that could extend stale work indefinitely. Reopen the heartbeat decision only after measured staging evidence shows a valid operation can exceed its existing lease budget.

## Retry and backoff ownership

The process runtime does not retry a thrown task inside the same process iteration.

- Provider-specific attempts remain owned by the existing provider runner.
- Cleanup, delivery, recovery, and upload-expiry replay remain owned by existing claim, release, idempotent deletion, and CAS contracts.
- An unexpected process, database, repository, or provider failure exits with a bounded code.
- Continuous systemd examples use `Restart=on-failure` with `RestartSec=30s` and a bounded start limit.
- One-shot timers wait for the next scheduled run and include jitter.
- Docker Compose examples use `restart: "no"`; they are for explicit manual validation, not production scheduling.

Do not add an in-process retry loop around provider calls or domain services. That would multiply existing provider attempts, hold leases longer, and weaken deterministic failure behavior.

## Readiness

Build before running the readiness command:

```bash
npm run build
npm run social:media-worker-readiness
```

The readiness result is a strict versioned JSON manifest. It contains only:

- configured and ready booleans;
- bounded readiness states;
- activation-required markers;
- retry ownership;
- process failure action and minimum restart backoff;
- lease mode and heartbeat decision.

It does not contain provider names, endpoints, buckets, regions, credentials, user IDs, asset IDs, object keys, OCR text, media bytes, signed URLs, or raw errors.

A `ready` operation is not running and does not imply the product capability is enabled. It only means its source dependencies are operationally available.

## Recommended startup order

After explicit authorization and deployment validation:

1. validate strict production configuration;
2. apply approved migrations before starting the new application version;
3. start the API and verify health and capabilities;
4. run worker readiness and archive only the privacy-safe manifest;
5. run one-shot upload expiry, cleanup, delivery recovery, and moderation recovery;
6. inspect aggregate exit status without querying private media content;
7. start moderation processing;
8. start derivative delivery processing;
9. observe aggregate failure categories and claim recovery;
10. enable public managed-media capability only after the full private-to-public path passes authorized staging validation.

Cleanup and expiry may run while the public product capability is disabled. Delivery and moderation workers must not be used to justify capability enablement without provider readiness and staging validation.

## Duplicate process behavior

Multiple cleanup processes compete through unique persisted claim tokens, leases, and exact state versions.

Multiple delivery or moderation processes compete through processing tokens, leases, exact state versions, stale-result rejection, and partial-output cleanup.

Multiple recovery processes compete through exact expired-state CAS.

Multiple upload-expiry processes may both attempt idempotent private deletion, but only one exact state-version transition can commit `failed/upload_expired`.

Do not introduce distributed locks outside these contracts unless a measured defect demonstrates that the existing claim and CAS behavior is insufficient.

## Crash recovery

- Cleanup: an expired claim becomes eligible for restart-safe replay; completed provider deletion is idempotent.
- Delivery process: an expired processing lease is recovered by the delivery recovery operation; stale variants are removed through the existing prefix cleanup path.
- Moderation process: an expired processing lease is recovered by the moderation recovery operation; stale results cannot commit after state-version change.
- Upload expiry: failed private deletion leaves the row pending; a later run retries deletion before terminal CAS.
- Graceful `SIGINT` or `SIGTERM`: the current operation settles, no next operation starts, and resources close in `finally`.

Never repair a worker crash by manually editing media state, processing tokens, state versions, cleanup operations, legal holds, or audit rows.

## Systemd templates

Templates live in `deploy/systemd/*.example`.

They are disabled by default because:

- service units require `/etc/smart-fitness/workers.enabled`;
- repository files are examples, not installed units;
- timers and continuous services require explicit operator enablement;
- environment values come from an external approved file;
- no secret value is embedded in the repository.

Before authorized installation, review user, group, working directory, npm path, environment-file path, batch size, poll interval, timer cadence, timeout, hardening directives, and host resource limits.

Remove the sentinel file before stopping units during an emergency. This prevents an accidental restart from beginning new work.

## Docker Compose template

`deploy/docker-compose.workers.yml.example` uses the profile `workers-manual`, a placeholder image, no published ports, read-only containers, no-new-privileges, and `restart: "no"`.

Use it only for explicit non-production validation after replacing the image and environment-file references. It does not provide production scheduling or restart backoff.

## Emergency disable

For an authorized deployed environment:

1. remove `/etc/smart-fitness/workers.enabled`;
2. stop continuous moderation and delivery services;
3. stop and disable worker timers;
4. leave in-flight operations time to settle within their bounded stop timeout;
5. disable the managed-media product capability separately if public operations must stop;
6. preserve database state, audit rows, legal holds, evidence, and private objects;
7. record only aggregate incident data and bounded failure categories.

Do not mass-delete objects, clear processing tokens, alter state versions, remove legal holds, or purge audit history as an emergency response.

## Rollback

Rollback order:

1. disable new product capability exposure if it was enabled;
2. remove the worker sentinel and stop schedules;
3. deploy the last compatible exact green backend SHA;
4. do not reverse migrations unless the approved migration plan explicitly provides a safe down path;
5. run recovery and cleanup only with commands compatible with the deployed schema;
6. verify API health, capabilities, and the privacy-safe worker manifest;
7. resume workers only after the incident cause is understood.

A code rollback does not justify deleting pending, reviewed, rejected, appealed, failed, held, or cleanup-eligible media.

## Logging and evidence

Direct worker output is limited to versioned aggregate JSON or bounded failure codes. Operational logs and alerts must not include:

- user or asset identifiers;
- object keys, signed URLs, or storage prefixes;
- OCR plaintext or media bytes;
- provider payloads, endpoints, model responses, or credentials;
- email, tokens, legal-hold details, or private workout data.

Store exact backend SHA, worker type, operation, bounded exit code, aggregate processed count, duration, and deployment event reference instead.
