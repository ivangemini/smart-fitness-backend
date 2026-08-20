# Knowledge quiz bank

Updated: 2026-08-20

This document defines the deterministic P18-D runtime boundary layered on the reviewed Knowledge contracts, publication gate, and editorial pipeline. It does not authorize live quiz generation, learning-state persistence, publication, provider activation, deployment, or production rollout.

## Authority

Canonical quiz items remain backend-authoritative and are tied to one exact immutable article version plus reviewed canonical claim IDs.

Normal mobile presentation never receives:

- `correctOptionId`;
- option feedback before a submitted answer is evaluated;
- review metadata;
- publication diagnostics;
- editorial/provider internals.

The server evaluates a submitted option against the canonical eligible bank. A raw `approved` item is not sufficient authority to present or evaluate a quiz.

## Two-stage eligibility

Quiz-bank preparation deliberately composes two deterministic gates.

First, `evaluateKnowledgePublication()` must accept the full canonical publication candidate. This preserves article/version identity, approved claims, allowlisted evidence, required quiz evidence, and Tier-3 article/claim/quiz human-review requirements.

Second, `evaluateKnowledgeQuizBank()` validates quiz-bank-specific invariants:

- every item parses through the strict canonical quiz schema;
- every item belongs to the requested exact article version;
- quiz item IDs are unique inside the bank;
- normalized question text is unique;
- referenced claim identity is unambiguous;
- claims belong to the same exact article version;
- claims and quiz items are approved;
- Tier-3 claims and quiz items are human-reviewed.

Either gate failing produces no eligible bank.

## Opaque eligible-bank boundary

`prepareKnowledgeQuizBank()` is the only supported constructor for the runtime bank consumed by assembly, presentation, and evaluation helpers.

The returned bank is:

- tied to one exact article-version ID and risk tier;
- available only after both publication and quiz-bank gates pass;
- compile-time branded and registered as a key in a module-private runtime `WeakMap`, so copying or reflecting its symbol properties does not create authority;
- a frozen opaque token that does not expose canonical quiz items or answer-bearing snapshots as object properties;
- backed by parsed/frozen canonical item snapshots stored only inside the module-private `WeakMap`, rather than retaining caller-owned mutable quiz objects.

This closes the previous bypass where an exported presentation/evaluation helper could receive an individually `approved` item without proving full bank/Tier-3 eligibility. Runtime membership is object-identity based; a structurally identical or symbol-reflected object is rejected. Serializing the bank token cannot reveal `correctOptionId`, option feedback or review metadata because those snapshots are not properties of the token.

## Assembly

`assembleKnowledgeQuiz()` accepts only an eligible bank, resolves its private canonical snapshots, applies stable question-type/id ordering, enforces a bounded item count, and returns presentation-safe quiz DTOs rather than raw canonical quiz items.

It does not:

- accept a raw item array;
- expose `correctOptionId`, option feedback or review metadata;
- expose the private canonical item snapshot through the bank token;
- regenerate or rewrite questions;
- silently substitute another article version;
- randomize historical identity;
- personalize selection through a model.

Future adaptive selection requires a separately reviewed contract and must preserve the same exact-version/eligible-bank authority.

## Presentation and evaluation

`toKnowledgeQuizPresentationItem()` resolves an item by ID inside the eligible bank and exposes only:

- quiz item ID;
- exact article-version ID;
- concept IDs;
- question type;
- question text;
- option IDs and labels.

`evaluateKnowledgeQuizSelection()` likewise resolves the private item snapshot and selected option inside the same eligible bank. It returns correctness plus only the selected option's bounded feedback.

Unknown item IDs, unknown option IDs, forged bank-shaped objects, reflected-brand forgeries, serialized/reconstructed bank tokens, or blocked publication/bank candidates fail closed.

The hidden answer key remains backend-only and is consumed only by server-side evaluation.

## Learning-state boundary

P18-E may later consume successful server-authoritative evaluation evidence for the same exact article version.

Reading, presentation, opening a quiz, or client-side state alone never proves `understood`. Quiz completion does not mutate workouts, nutrition, goals, Labs, recovery, or safety.

## Non-goals

This package does not add:

- API routes;
- database migrations or quiz-attempt persistence;
- learning-state persistence;
- XP, levels, streaks, badges, leaderboards, or reward loops;
- live model/provider calls;
- arbitrary end-user quiz generation;
- automatic content publication;
- Coach mutation authority;
- cross-domain writes;
- deployment or production rollout.
