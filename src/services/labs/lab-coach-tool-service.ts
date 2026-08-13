import type { LabResultSemanticState } from '../../modules/labs/contracts.js';
import {
  COACH_LAB_TOOL_CONTRACT_VERSION,
  compareLabPanelsToolOutputSchema,
  getAbnormalBiomarkersToolOutputSchema,
  getBiomarkerHistoryToolOutputSchema,
  getLabResultsToolOutputSchema,
  type CoachLabResultFact,
  type CompareLabPanelsToolOutput,
  type GetAbnormalBiomarkersToolOutput,
  type GetBiomarkerHistoryToolOutput,
  type GetLabResultsToolOutput,
} from '../../modules/coach/context/lab-tool-contracts.js';
import type { LabReadRepository } from '../../repositories/lab-read-repository.js';
import type { LabResultRow } from '../../schema/labs.js';
import type { LabPanelComparisonService } from './lab-panel-comparison-service.js';

const clampLimit = (
  value: number | undefined,
  fallback: number,
  max: number,
): number => {
  if (value === undefined || !Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(1, value));
};

const toFact = (row: LabResultRow): CoachLabResultFact => ({
  markerId: row.markerId,
  value: row.value,
  unit: row.unit,
  referenceInterval:
    row.referenceUnit !== null
      ? {
          low: row.referenceLow,
          high: row.referenceHigh,
          unit: row.referenceUnit,
        }
      : null,
  semanticState: row.semanticState as LabResultSemanticState,
  collectedAt: row.collectedAt.toISOString(),
});

export class LabCoachToolService {
  constructor(
    private readonly dependencies: {
      reads: Pick<LabReadRepository, 'listLatestMarkers' | 'listMarkerHistory'>;
      comparison: Pick<LabPanelComparisonService, 'compare'>;
    },
  ) {}

  async getLabResults(input: {
    userId: string;
    limit?: number;
  }): Promise<GetLabResultsToolOutput> {
    const limit = clampLimit(input.limit, 50, 100);
    const rows = await this.dependencies.reads.listLatestMarkers(
      input.userId,
      limit,
    );
    return getLabResultsToolOutputSchema.parse({
      version: COACH_LAB_TOOL_CONTRACT_VERSION,
      results: rows.map(toFact),
    });
  }

  async getBiomarkerHistory(input: {
    userId: string;
    markerId: string;
    limit?: number;
  }): Promise<GetBiomarkerHistoryToolOutput> {
    const limit = clampLimit(input.limit, 50, 200);
    const rows = await this.dependencies.reads.listMarkerHistory({
      userId: input.userId,
      markerId: input.markerId,
      limit,
    });
    return getBiomarkerHistoryToolOutputSchema.parse({
      version: COACH_LAB_TOOL_CONTRACT_VERSION,
      markerId: input.markerId,
      results: rows.map(toFact),
    });
  }

  async getAbnormalBiomarkers(input: {
    userId: string;
    limit?: number;
  }): Promise<GetAbnormalBiomarkersToolOutput> {
    const limit = clampLimit(input.limit, 50, 100);
    const rows = await this.dependencies.reads.listLatestMarkers(
      input.userId,
      100,
    );
    const abnormal = rows
      .filter(
        (row) =>
          row.semanticState === 'borderline' ||
          row.semanticState === 'out_of_range' ||
          row.semanticState === 'significantly_out_of_range',
      )
      .slice(0, limit)
      .map(toFact);
    return getAbnormalBiomarkersToolOutputSchema.parse({
      version: COACH_LAB_TOOL_CONTRACT_VERSION,
      results: abnormal,
    });
  }

  async compareLabPanels(input: {
    userId: string;
    previousDocumentId: string;
    currentDocumentId: string;
  }): Promise<CompareLabPanelsToolOutput> {
    const comparison = await this.dependencies.comparison.compare(input);
    return compareLabPanelsToolOutputSchema.parse({
      version: COACH_LAB_TOOL_CONTRACT_VERSION,
      previousCollectedAt: comparison.previousCollectedAt.toISOString(),
      currentCollectedAt: comparison.currentCollectedAt.toISOString(),
      items: comparison.items.map((item) => ({
        markerId: item.markerId,
        state: item.state,
        previous: item.previous
          ? {
              markerId: item.previous.markerId,
              value: item.previous.value,
              unit: item.previous.unit,
              referenceInterval:
                item.previous.referenceUnit !== null
                  ? {
                      low: item.previous.referenceLow,
                      high: item.previous.referenceHigh,
                      unit: item.previous.referenceUnit,
                    }
                  : null,
              semanticState: item.previous.semanticState,
              collectedAt: item.previous.collectedAt.toISOString(),
            }
          : null,
        current: {
          markerId: item.current.markerId,
          value: item.current.value,
          unit: item.current.unit,
          referenceInterval:
            item.current.referenceUnit !== null
              ? {
                  low: item.current.referenceLow,
                  high: item.current.referenceHigh,
                  unit: item.current.referenceUnit,
                }
              : null,
          semanticState: item.current.semanticState,
          collectedAt: item.current.collectedAt.toISOString(),
        },
      })),
    });
  }
}
