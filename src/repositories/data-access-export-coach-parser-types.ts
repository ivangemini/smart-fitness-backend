import type { CoachExportOutcome } from '../privacy/data-access-export-coach-contract.js';

export type CoachExportOutcomePatch = Partial<
  Omit<CoachExportOutcome, 'automaticApplication'>
>;
