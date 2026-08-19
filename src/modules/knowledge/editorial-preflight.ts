import type { KnowledgeEditorialEvidencePack } from './editorial-contracts.js';

export type KnowledgeEditorialPreflightIssueCode =
  | 'primary_concept_missing'
  | 'source_not_allowlisted'
  | 'excerpt_source_missing';

export type KnowledgeEditorialPreflightIssue = {
  code: KnowledgeEditorialPreflightIssueCode;
  referenceId?: string;
};

export class KnowledgeEditorialPreflightError extends Error {
  readonly issues: KnowledgeEditorialPreflightIssue[];

  constructor(issues: KnowledgeEditorialPreflightIssue[]) {
    super('Knowledge editorial evidence pack failed preflight validation.');
    this.name = 'KnowledgeEditorialPreflightError';
    this.issues = issues;
  }
}

export const assertKnowledgeEditorialEvidencePackReady = (
  pack: KnowledgeEditorialEvidencePack,
): void => {
  const issues: KnowledgeEditorialPreflightIssue[] = [];

  if (!pack.conceptIds.includes(pack.primaryConceptId)) {
    issues.push({ code: 'primary_concept_missing' });
  }

  const sourceIds = new Set(pack.sources.map((source) => source.id));
  for (const source of pack.sources) {
    if (!source.allowlisted) {
      issues.push({ code: 'source_not_allowlisted', referenceId: source.id });
    }
  }
  for (const excerpt of pack.excerpts) {
    if (!sourceIds.has(excerpt.sourceId)) {
      issues.push({
        code: 'excerpt_source_missing',
        referenceId: excerpt.id,
      });
    }
  }

  if (issues.length > 0) {
    throw new KnowledgeEditorialPreflightError(issues);
  }
};
