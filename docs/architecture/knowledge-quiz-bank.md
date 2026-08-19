# Knowledge quiz bank

Updated: 2026-08-19

This document defines the first deterministic P18-D runtime boundary layered on the reviewed Knowledge contracts and editorial pipeline. It does not authorize live quiz generation, learning-state persistence, publication, provider activation, deployment, or production rollout.

## Authority

Canonical quiz items remain backend-authoritative and are tied to one exact immutable article version plus reviewed canonical claim IDs. Normal mobile presentation never receives `correctOptionId`, option feedback, review metadata, or publication diagnostics before an answer is evaluated.

The server evaluates a submitted option against the canonical approved item. A missing option or a non-approved quiz item fails closed rather than producing an evaluation result.

## Eligibility

`evaluateKnowledgeQuizBank()` blocks a bank when any item is structurally invalid, belongs to another article version, duplicates normalized question text, references a missing/wrong-version/unapproved claim, is itself not approved, or lacks required human review for Tier 3 material.

This validation is deliberately deterministic and provider-neutral. Editorial model output is not publication authority.

## Assembly

`assembleKnowledgeQuiz()` selects only approved items for the exact article version, applies a stable question-type/id ordering, and enforces a bounded item count. It does not generate, rewrite, randomize, or silently migrate historical questions.

The first ordering is deterministic rather than personalized. Future adaptive selection requires an explicit reviewed contract and must preserve exact-version evidence.

## Presentation and evaluation

`toKnowledgeQuizPresentationItem()` exposes only question identity, exact article-version identity, concepts, question type, prompt, and option IDs/labels.

`evaluateKnowledgeQuizSelection()` returns the evaluated selected option, correctness, and only that option's bounded feedback. The hidden answer key remains backend-only.

P18-E learning state may later consume reviewed evaluation evidence, but reading or presentation alone must never imply `understood`.

## Non-goals

This package does not add API routes, database migrations, quiz-attempt persistence, XP, levels, streaks, badges, live model calls, arbitrary end-user quiz generation, Coach mutation authority, or cross-domain writes.
