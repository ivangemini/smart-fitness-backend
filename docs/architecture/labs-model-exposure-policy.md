# Labs → Coach / Model Exposure Policy

Updated: 2026-08-15

This document defines the server-side trust boundary for exposing Labs data to Coach/model execution.

## Allowed model/tool input

Only confirmed, structured, owner-scoped Labs facts may cross the Coach/model boundary:

- normalized marker identifier;
- confirmed numeric value and unit;
- confirmed reference interval when available;
- descriptive semantic classification;
- collection timestamp;
- bounded panel-comparison state derived from confirmed facts.

The canonical runtime contract is `src/modules/coach/context/lab-tool-contracts.ts`.

## Prohibited input

The Coach/model boundary must not receive:

- raw uploaded document bytes;
- private object-storage keys or signed URLs;
- OCR/extracted full-document text;
- unreviewed extraction drafts;
- provider request/response payloads;
- provider credentials or internal endpoints;
- hidden prompts or hidden reasoning;
- treatment, prescription, medication-dose or pharmacology mutation authority.

Unknown fields at the Labs tool-contract boundary are rejected rather than silently stripped.

## Authority and confirmation

Labs documents and drafts remain private server-authoritative data. A result becomes eligible for Coach/model use only after the explicit review/confirmation path materializes it as a confirmed `lab_results` fact owned by the authenticated user.

`LabInterpretationContextService` independently enforces confirmed-document context, bounded result counts, `rawDocumentIncluded: false`, and `treatmentMutationAllowed: false`.

## Comparison semantics

Comparison output is descriptive classification movement, not diagnosis, treatment guidance, or a claim of clinical improvement/worsening. The model/tool layer may explain the structured state but may not override deterministic classification or invent unsupported health-outcome conclusions.

## Failure behavior

If required confirmed facts are unavailable, ownership cannot be proven, result bounds are exceeded, or a provider/runtime capability is unavailable, the path fails closed. Raw/private source material is not used as a fallback.

## Regression contract

`src/modules/coach/context/lab-tool-contracts.test.ts` verifies the explicit exposure policy and rejects raw document/OCR/provider extras at the model/tool schema boundary.
