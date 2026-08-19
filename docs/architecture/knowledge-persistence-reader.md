# Knowledge persistence and published reader

Status: Phase 18 P18-A implementation contract.

## Authority

Canonical Knowledge content is service-shared backend state. It is not account-owned learning state and it does not participate in private fitness synchronization.

Stable article identity is separated from immutable localized article versions. Claims, evidence sources and quiz links use relational identities. Bounded quiz options remain JSONB because they have no independent ownership or query lifecycle.

## Published-reader boundary

The authenticated reader API is user-independent: authentication protects the application surface, but the query does not read account fitness, nutrition, Labs, Coach or learning data.

A row having `published_at` is not sufficient for delivery. The repository reconstructs the full article/version/claim/source/quiz candidate and the reader service reruns `evaluateKnowledgePublication()`. Invalid evidence, unapproved claims, invalid quiz links or missing Tier-3 human review therefore fail closed.

Published DTOs omit editorial authority fields including `reviewState`, `humanReviewed` and source `allowlisted` state. Quiz answer keys, claim linkage used for validation and per-option feedback remain backend-only; the article reader exposes only question text and option labels. A later quiz-evaluation endpoint may reveal bounded correctness/explanation only after an explicit submitted answer.

## Library discovery

`GET /v1/knowledge/articles` supports bounded discovery over the already-published projection:

- exact `locale` (`en` or `ru`);
- optional exact `category`;
- optional exact canonical `conceptId`;
- optional trimmed free-text `query` up to 80 characters over title, summary and slug;
- optional response `limit` from 1 to 200.

The repository may load at most 500 latest unique published candidates for one locale. Publication eligibility is evaluated before category/concept/search filtering and before the requested response limit is applied. Therefore an invalid candidate cannot consume a requested result slot, and search never expands into unrestricted evidence or provider retrieval.

## Localization

`KnowledgeArticle` is stable across languages. `KnowledgeArticleVersion` is immutable and keyed by article, locale and positive version. Initial supported locales are `en` and `ru`.

## Privacy and lifecycle

Canonical content is classified as `service_shared`. Individual account deletion does not remove shared Knowledge content. Future read/quiz history, mastery or recommendation state requires a separate account-owned persistence, export and deletion contract.

## Explicit non-goals

This slice does not add:

- article/editorial write APIs;
- model-provider generation or auto-publication;
- account learning state;
- quiz scoring persistence;
- Coach recommendation selection;
- public unauthenticated Knowledge access;
- production migration execution or deployment.
