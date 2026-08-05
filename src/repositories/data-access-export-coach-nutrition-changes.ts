import type { CoachExportNutritionTotals } from '../privacy/data-access-export-coach-contract.js';
import {
  readNumber,
  readRecord,
} from './data-access-export-coach-parser-common.js';

export const parseNutritionChanges = (
  value: unknown,
  field: string,
): CoachExportNutritionTotals => {
  const record = readRecord(value, field);
  return {
    calories: readNumber(record.calories, `${field}.calories`, -20_000, 20_000),
    protein: readNumber(record.protein, `${field}.protein`, -2_000, 2_000),
    carbs: readNumber(record.carbs, `${field}.carbs`, -4_000, 4_000),
    fats: readNumber(record.fats, `${field}.fats`, -1_000, 1_000),
  };
};
