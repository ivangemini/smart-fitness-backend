import type { KnowledgeEditorialArticleDraft } from './editorial-contracts.js';

export const renderKnowledgeEditorialDraftMarkdown = (
  draft: KnowledgeEditorialArticleDraft,
): string =>
  draft.sections
    .map((section) => `## ${section.heading}\n\n${section.bodyMarkdown.trim()}`)
    .join('\n\n');
