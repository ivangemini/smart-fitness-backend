# Knowledge editorial generation and verification

Status: Phase 18 P18-B source contract.

## Purpose

Canonical educational content is prepared ahead of user consumption. The model is an editorial tool, not publication authority and not the source of truth.

The provider-neutral pipeline is:

1. reviewed editorial brief + allowlisted evidence excerpts;
2. deterministic evidence-pack preflight before any model call;
3. structured article draft;
4. independent claim verification;
5. structured quiz generation;
6. independent quiz validation;
7. deterministic review-readiness gate;
8. separate canonicalization/reviewer action in a later package.

No stage in this package writes canonical Knowledge rows or changes `reviewState` to `approved`.

## Editorial brief and evidence pack

A run receives only a bounded `knowledge-editorial-v1` evidence pack:

- stable article identity and locale;
- article format and risk tier;
- primary/related concepts;
- explicit learning objectives;
- explicit required section kinds;
- allowlisted source metadata;
- bounded source excerpts with source identity and optional locator.

Before any model call, deterministic preflight verifies that the primary concept belongs to the brief, every source is allowlisted, and every excerpt references a source in the same bounded pack. A failed preflight stops the pipeline before evidence crosses the model boundary.

The provider is not given unrestricted application state, private user data, raw Labs documents or an open-ended internet browsing authority through this contract.

## Structured article draft

The draft contains ephemeral editorial IDs, not canonical database UUID authority. It returns:

- title and summary;
- typed sections such as `overview`, `mechanism`, `evidence`, `practical_application`, `uncertainty`, `misconceptions` and `summary`;
- material claims with evidence strength and source IDs.

Required section coverage is checked deterministically. Markdown is rendered from structured sections by one deterministic helper instead of accepting multiple ad-hoc transformations. Ephemeral source, excerpt, claim, quiz and validation identities must also be unique inside their bounded stage.

## Claim verification

Claims are independently evaluated as:

- `supported`;
- `unsupported`;
- `needs_human_review`.

Verification can only cite source IDs already attached to the draft claim. A `supported` verification must include at least one supporting source and cannot carry issue codes. Unsupported claims block review-readiness. Missing evidence, source mismatch, unknown verification identities and duplicate verification records also block or fail at the structured boundary.

## Quiz generation and validation

Quiz items use ephemeral editorial IDs and remain claim/concept linked. Single-select v1 requires exactly four unique option IDs and a correct option that references one of those IDs.

A separate validation stage classifies each item as `valid`, `invalid` or `needs_human_review`. A `valid` validation cannot simultaneously carry issue codes. Invalid, unknown, duplicate or missing validation blocks review-readiness or fails at the structured boundary. The later published reader does not expose the answer key or per-option feedback before a submitted answer.

## Human review

`review_ready` is not `approved` and is never publication evidence.

Tier-3 medical-adjacent/Labs educational material always returns `humanReviewRequired=true`, even if automated checks otherwise pass. Any automated stage may also escalate lower-risk material to human review.

## Explicit non-goals

This package does not add:

- a configured model provider;
- source discovery or unrestricted web retrieval;
- canonical database writes;
- article approval/publication actions;
- user learning state;
- Coach recommendation selection;
- production jobs, queues, schedules or deployment.
