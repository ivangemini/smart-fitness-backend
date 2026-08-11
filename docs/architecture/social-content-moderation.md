# Social Content Moderation Architecture

## Scope

Phase S6 introduced a pre-publication gate for Social text surfaces. The same centralized boundary now covers:

- workout-post captions;
- workout comments;
- Story captions;
- profile usernames;
- profile display names;
- profile bios.

It does not replace the S5 report, evidence, operator queue, hide/restore, restriction, block, rate-limit, or feed-cache contours. It does not create reports or apply restrictions. Previously published content is not hidden by this module.

Image upload, image moderation, OCR, object storage, CDN, and managed-media delivery remain separate Social media concerns. Story caption moderation does not bypass or replace the existing `story_image` moderation lifecycle.

## Responsibility boundary

Content Moderation is a separate backend domain module. It does not import or reuse Coach orchestrators, Coach run contracts, or Coach prompts.

```text
Social create/update endpoint
→ existing ownership / visibility / restriction / rate-limit checks
→ Content Moderation Orchestrator
→ deterministic text preprocessing
→ provider-neutral ContentModerationProvider
→ strict schema-v1 response parser
→ deterministic social-text-v1 policy worker
→ allow | review_required | reject
→ Social persistence and privacy-safe moderation-run audit
```

Only low-level transport concepts may be shared with other model-backed modules. Social provider configuration and provider identifiers remain backend-only.

Story captions use the same DB-backed orchestrator and `social-text-v1` policy as other Social UGC, but they have their own `story_caption` surface and content-hash domain. Caption moderation completes before a Story row is created or an approved `story_image` is attached to it.

## Deterministic authority

The provider returns bounded category signals. It does not decide whether content is published.

The versioned TypeScript policy worker is the final authority:

- deterministic prohibited username and obvious spam rules cannot be overridden;
- high-confidence, high-severity prohibited signals can be rejected;
- ambiguous or false-positive-sensitive signals become `review_required`;
- low-risk fitness, nutrition, wellbeing, and body-progress discussion is allowed unless prohibited context is present;
- no exact age is inferred from content or appearance.

`review_required` is currently a typed non-public terminal result. There is no pending-profile or operator-review UI in S6. The previously approved profile remains visible until a new revision receives `allow`; a Story with a review-required caption is not created.

## Versioned contracts

Provider output must match all of the following exactly:

- `schemaVersion: 1`;
- `policyVersion: social-text-v1`;
- a bounded array of unique category signals;
- known category, confidence, severity, and reason-code enums;
- no unknown fields.

Unknown critical versions, fields, duplicate categories, malformed JSON, or unbounded output fail closed. Raw provider responses and provider prose are never public API authority.

Public Social errors are bounded to:

- `SOCIAL_CONTENT_MODERATION_REJECTED`;
- `SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED`;
- `SOCIAL_CONTENT_MODERATION_UNAVAILABLE`;
- `SOCIAL_CONTENT_MODERATION_TIMEOUT`;
- `SOCIAL_CONTENT_MODERATION_RETRYABLE_FAILURE`;
- `SOCIAL_CONTENT_MODERATION_INVALID_RESULT`.

Provider and model identifiers are not returned in Social DTOs or errors. Story moderation submission-key reuse with changed caption text is mapped back to the existing `SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE` Story contract.

## Persistence and privacy

Migration `0023_social_content_moderation_runs` created `social_content_moderation_runs`. Migration `0043_story_caption_moderation_surface` forward-safely extends the table's closed surface CHECK constraint to admit `story_caption`; it does not add raw-text storage or a new table.

The audit stores:

- authenticated owner;
- target text surface;
- bounded submission identity;
- SHA-256 content hash;
- schema and policy versions;
- bounded provider and model identifiers;
- structured category signals;
- deterministic decision and reason codes;
- attempts, latency, terminal state, and bounded failure code;
- created and finished timestamps.

It does not store raw user text, raw provider payloads, prompts, chain-of-thought, auth tokens, email, device/session data, private workouts, Nutrition data, measurements, limitations, recovery data, or Coach context. User deletion cascades to owned moderation runs.

Submission identity plus content hash provides idempotent replay and prevents a moderation result from being applied to a changed revision. The hash includes the moderation surface, so identical text on `story_caption` and `workout_caption` does not share moderation identity.

## Story caption fail-closed semantics

When Story caption moderation is enforced:

- `allow` may proceed to existing Story idempotency/media attachment checks;
- `review_required` returns the standard non-public moderation error and creates no Story;
- `reject` creates no Story;
- provider unavailable/timeout/retry exhaustion/invalid output fail closed and create no Story;
- the already-approved managed Story image remains unattached and available for a later safe retry;
- captionless Story creation does not call the text provider;
- the existing Story DTO, caption read endpoint, visibility, expiry, block filtering, deletion and managed-media contracts remain unchanged.

## Rollout and capability contract

Source completion is independent from production activation.

Safe defaults:

```env
SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED=false
SOCIAL_CONTENT_MODERATION_PROVIDER=openai_compatible
SOCIAL_CONTENT_MODERATION_BASE_URL=
SOCIAL_CONTENT_MODERATION_API_KEY=
SOCIAL_CONTENT_MODERATION_MODEL=
SOCIAL_CONTENT_MODERATION_TIMEOUT_MS=8000
SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS=2
```

When enforcement is disabled:

- the provider is not called;
- no moderation audit is created;
- existing Social trim, validation, persistence, offline/session, restriction, and rate-limit behavior remains unchanged.

When enforcement is enabled:

- missing provider credentials/model produce a typed unavailable result;
- mandatory unavailable, timeout, invalid, review, or reject outcomes do not publish new content;
- comment insert and notification remain atomic;
- a failed profile revision does not replace the approved profile;
- a failed Story caption does not consume or attach its approved managed image.

`GET /v1/social/capabilities` advertises schema version 1, whether text moderation enforcement is required, and `reviewRequiredBehavior: not_public`. It exposes no provider metadata.

No production provider, credentials, environment change, migration execution, or enforcement activation is included in source completion.

## Future image and composition compatibility

The orchestrator, run persistence, decision enum, failure enum, policy versioning, and provider-neutral boundary are surface-oriented. Future Story text-overlay/composition work must either use a separately audited moderation surface for persisted structured text or ensure text is covered by the managed image/OCR moderation path; it must not introduce an unmoderated text side channel.
