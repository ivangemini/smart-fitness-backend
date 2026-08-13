import type { LabResultSemanticState } from '../../modules/labs/contracts.js';
import {
  LAB_INTERPRETATION_CONTEXT_VERSION,
  type LabInterpretationContext,
  type LabInterpretationResultFact,
} from '../../modules/labs/interpretation-context.js';
import type { LabPanelComparisonItem } from '../../modules/labs/panel-comparison.js';
import type { LabReadRepository } from '../../repositories/lab-read-repository.js';
import type { LabRepository } from '../../repositories/lab-repository.js';
import type { LabResultRow } from '../../schema/labs.js';
import type { LabPanelComparisonService } from './lab-panel-comparison-service.js';

const MAX_INTERPRETATION_RESULTS_PER_PANEL = 200;

export class LabInterpretationContextServiceError extends Error {
  constructor(
    readonly code: 'LAB_INTERPRETATION_NOT_AVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'LabInterpretationContextServiceError';
  }
}

const toFact = (row: LabResultRow): LabInterpretationResultFact => ({
  markerId: row.markerId,
  value: row.value,
  unit: row.unit,
  semanticState: row.semanticState as LabResultSemanticState,
  referenceInterval:
    row.referenceUnit !== null
      ? {
          low: row.referenceLow,
          high: row.referenceHigh,
          unit: row.referenceUnit,
        }
      : null,
  collectedAt: row.collectedAt.toISOString(),
});

const comparisonFacts = (items: readonly LabPanelComparisonItem[]) =>
  items.map((item) => ({ markerId: item.markerId, state: item.state }));

const requireBoundedResults = (rows: LabResultRow[]): LabResultRow[] => {
  if (rows.length === 0 || rows.length > MAX_INTERPRETATION_RESULTS_PER_PANEL) {
    throw new LabInterpretationContextServiceError(
      'LAB_INTERPRETATION_NOT_AVAILABLE',
      'Lab interpretation context is empty or exceeds the supported result limit',
    );
  }
  return rows;
};

export class LabInterpretationContextService {
  constructor(
    private readonly dependencies: {
      documents: Pick<LabRepository, 'getOwnedDocument' | 'listOwnedDocuments'>;
      reads: Pick<LabReadRepository, 'listDocumentResults'>;
      comparison: Pick<LabPanelComparisonService, 'compare'>;
    },
  ) {}

  async build(input: {
    userId: string;
    documentId: string;
  }): Promise<LabInterpretationContext> {
    const current = await this.dependencies.documents.getOwnedDocument(
      input.userId,
      input.documentId,
    );
    if (
      !current ||
      current.status !== 'confirmed' ||
      current.collectedAt === null
    ) {
      throw new LabInterpretationContextServiceError(
        'LAB_INTERPRETATION_NOT_AVAILABLE',
        'Confirmed Lab document is not available for interpretation',
      );
    }

    const ownedDocuments = await this.dependencies.documents.listOwnedDocuments(
      input.userId,
      100,
    );
    const previous =
      ownedDocuments
        .filter(
          (candidate) =>
            candidate.id !== current.id &&
            candidate.status === 'confirmed' &&
            candidate.collectedAt !== null &&
            candidate.collectedAt.getTime() < current.collectedAt!.getTime(),
        )
        .sort(
          (left, right) =>
            right.collectedAt!.getTime() - left.collectedAt!.getTime(),
        )[0] ?? null;

    const currentResults = requireBoundedResults(
      await this.dependencies.reads.listDocumentResults({
        userId: input.userId,
        documentId: current.id,
        limit: MAX_INTERPRETATION_RESULTS_PER_PANEL + 1,
      }),
    );

    if (!previous) {
      return {
        version: LAB_INTERPRETATION_CONTEXT_VERSION,
        scope: 'confirmed_structured_facts_only',
        current: {
          documentId: current.id,
          collectedAt: current.collectedAt.toISOString(),
          results: currentResults.map(toFact),
        },
        previous: null,
        comparison: [],
        guardrails: {
          classificationIsNotDiagnosis: true,
          comparisonIsNotHealthOutcome: true,
          treatmentMutationAllowed: false,
          rawDocumentIncluded: false,
        },
      };
    }

    const [previousResultsRaw, comparison] = await Promise.all([
      this.dependencies.reads.listDocumentResults({
        userId: input.userId,
        documentId: previous.id,
        limit: MAX_INTERPRETATION_RESULTS_PER_PANEL + 1,
      }),
      this.dependencies.comparison.compare({
        userId: input.userId,
        previousDocumentId: previous.id,
        currentDocumentId: current.id,
      }),
    ]);
    const previousResults = requireBoundedResults(previousResultsRaw);

    return {
      version: LAB_INTERPRETATION_CONTEXT_VERSION,
      scope: 'confirmed_structured_facts_only',
      current: {
        documentId: current.id,
        collectedAt: current.collectedAt.toISOString(),
        results: currentResults.map(toFact),
      },
      previous: {
        documentId: previous.id,
        collectedAt: previous.collectedAt!.toISOString(),
        results: previousResults.map(toFact),
      },
      comparison: comparisonFacts(comparison.items),
      guardrails: {
        classificationIsNotDiagnosis: true,
        comparisonIsNotHealthOutcome: true,
        treatmentMutationAllowed: false,
        rawDocumentIncluded: false,
      },
    };
  }
}
