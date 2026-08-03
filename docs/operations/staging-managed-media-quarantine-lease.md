# Staging Managed-Media Quarantine Lease

## Purpose

The private-quarantine smoke scenario intentionally deletes its synthetic asset after create, signed upload, completion, owner read, and replay verification. That cleanup boundary previously prevented later staging scenarios from safely composing moderation processing, recovery, derivative delivery, expiry, or cleanup evidence around the same verified synthetic asset.

The quarantine lease adds one internal callback boundary without changing the released API, persistence model, media lifecycle, worker claims, public capability state, provider configuration, or cleanup rules.

## Sequence

```text
capabilities disabled
→ create private synthetic upload
→ replay create
→ signed PUT
→ complete to quarantined
→ replay complete
→ validated owner read
→ callback receives a frozen quarantine lease
→ mandatory asset deletion
→ replay deletion
→ capabilities still disabled
```

The callback runs only at the first normal deletion boundary. Reaching that boundary proves the existing smoke core has already validated the exact quarantined owner asset.

## Lease contents

The callback receives only:

- asset ID;
- exact asset type;
- exact quarantined state version.

The object is frozen. It contains no owner ID, auth credential, access or refresh token, signed URL, signed header, object key, media bytes, source hash, provider payload, database row, moderation signal, OCR text, public descriptor, or raw error.

Dynamic lease fields remain memory-only and are not copied into the provider result or evidence.

## Failure and cleanup behavior

Callback failure is bounded and redacted:

- the callback outcome becomes `failed`;
- no raw exception is retained;
- the original asset deletion still runs;
- deletion replay and the final disabled-capability check still run when the underlying smoke scenario permits them.

If normal deletion fails after a successful callback, the existing smoke core performs its one bounded cleanup attempt. Callback outcome and media outcome remain separate so a successful processing callback cannot conceal incomplete asset cleanup.

The callback does not start when upload creation, signed transfer, completion, completion replay, or owner quarantine validation fails.

## Intended next composition

A subsequent P6 slice may use the lease to run one injected, owner-safe processing/recovery scenario before deletion. That later slice must independently preserve:

- public capabilities disabled before and after work;
- synthetic asset isolation;
- bounded attempts and polling;
- strict state and state-version validation;
- no unscoped global worker execution against unrelated assets;
- cleanup after callback success or failure;
- fixed privacy-safe evidence.

This lease alone does not run a worker, call a provider, deploy code, start a schedule, enable a capability, perform a real staging request, or prove moderation quality.
