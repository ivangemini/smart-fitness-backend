# Coach → Knowledge Finding Authority

Updated: 2026-08-20

Status: Phase 18-G prerequisite source contract. This package establishes a trustworthy typed finding projection from existing persisted deterministic Combined Coach runs. It does not attach Knowledge, select an article, create a report scheduler, or activate a provider.

## Decision

P18-G must reuse an existing authoritative Coach surface instead of inventing a new report subsystem. The current backend already persists two deterministic Combined Coach outputs with explicit final-guardrail policy versions:

- `combined_review` / `combined-coach-review-v1`;
- `combined_proposal_review` / `combined-coach-proposal-v3`.

Their deterministic workers emit bounded issue codes from reviewed TypeScript policy. Those persisted issue identities are the first eligible backend source for a Coach → Knowledge finding bridge.

The bridge is deliberately fail closed:

`repository-loaded CoachRunWithAgents envelope → persisted Combined Coach run → exact request/result/policy match → exact allowlisted issue identity → typed normalized Coach finding`

Free-form model text, arbitrary `result` fields, raw/unscoped row-shaped input, mobile insight labels and unknown future issue codes are not finding authority.

## Source provenance

The bridge consumes the existing repository/service envelope shape `{ run, agentRuns }`, not a synthetic flattened run object. This keeps the projection aligned with the owner-scoped persisted object returned by `CoachRunRepository.getWithAgents()` and by the existing Coach run/trust surfaces. A bare row is intentionally rejected at this boundary; callers must first load the authenticated user-scoped repository envelope.

A run is eligible only when all of the following hold:

- the input has the repository envelope shape and `agentRuns` is an array;
- `run.domain === combined`;
- request type is exactly `combined_review` or `combined_proposal_review`;
- run status is terminal `completed` or `rejected`;
- persisted `policyVersions.finalGuardrail` matches the currently reviewed source policy for that request type;
- persisted result kind matches request type and terminal status;
- persisted review repeats the exact same reviewed policy version;
- every projected issue has an exact known code, domain and severity combination;
- duplicate issue identities fail closed.

The source run UUID remains attached to every normalized finding. Presentation text is not identity and is not forwarded as recommendation authority.

## Finding policy v1

`coach-knowledge-finding-v1` normalizes existing deterministic source issue codes to stable lower-snake finding codes compatible with the Phase 18 recommendation boundary.

The bridge also assigns bounded deterministic priority from source severity:

- `hard_block` → 100;
- `modify` → 80;
- `input_required` → 60;
- `warning` → 40.

This priority is deterministic ordering metadata only. It does not authorize an article. P18-F mapping rules remain the only allowlist that can make a finding eligible for a Knowledge recommendation.

A source-policy change is not silently accepted. New or changed Coach issue semantics require an explicit update of this finding authority and, where relevant, a new finding-policy version/mapping review.

## Safety and scope

Normalizing a Coach issue does not mean every issue should produce education. In particular, a hard block or movement restriction remains authoritative Coach/Safety state; Knowledge is optional context only when a separately reviewed P18-F mapping permits it.

The bridge does not:

- diagnose or prescribe;
- convert safety state into treatment advice;
- override Coach hard blocks or confirmations;
- mutate workouts, nutrition, goals, Labs, recovery or safety;
- expose raw Labs documents, OCR, provider payloads or model prompts;
- persist delivery history;
- infer `read` or `understood` learning state;
- create notifications, push delivery, background execution or a new cadence.

## Mobile Proactive Coach boundary

Local mobile `ProactiveInsight.kind` values are intentionally outside this authority. A mobile-shaped object cannot satisfy the persisted Combined Coach repository-envelope provenance contract and therefore normalizes to no findings.

This preserves the existing Phase 16 local Proactive Coach trust domain. A future Proactive → Learn bridge still requires an explicit reviewed server-derived provenance contract or equivalent backend finding.

## P18-F / P18-G integration

After P18-F is merged and stable, a host integration may adapt each `CoachKnowledgeFinding` into the strict P18-F normalized-finding input by using only:

- stable `findingId`;
- stable lower-snake `findingCode`;
- finding-policy version;
- deterministic priority;
- source Coach run UUID.

P18-F then owns mapping compatibility, publication eligibility, exact article/version selection, learning-state suppression, cooldown/frequency policy and deduplication.

P18-G may attach only the resulting approved recommendation to the existing Coach run surface. If finding normalization or Knowledge selection returns nothing, the underlying Coach run remains unchanged and usable.

## Validation contract

Focused tests must prove:

- actual repository-envelope-shaped Combined Review findings normalize deterministically;
- actual repository-envelope-shaped Combined Proposal findings normalize deterministically;
- completed and rejected deterministic runs preserve provenance;
- a bare run row without the repository envelope fails closed;
- unknown/model-invented codes fail closed;
- known codes with altered domain/severity fail closed;
- duplicate identities fail closed;
- stale/legacy source policy versions fail closed;
- mismatched request/result provenance fails closed;
- local/mobile insight-shaped objects cannot masquerade as backend findings.
