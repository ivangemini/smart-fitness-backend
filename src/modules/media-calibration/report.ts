import {
  MEDIA_CALIBRATION_CATEGORIES,
  MEDIA_CALIBRATION_FAILURE_KINDS,
  type MediaCalibrationCategoryReport,
  type MediaCalibrationReport,
} from './contracts.js';

export const renderMediaCalibrationJson = (
  report: MediaCalibrationReport,
): string => `${JSON.stringify(report)}\n`;

const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text;
};

const row = (...values: (string | number)[]): string =>
  values.map(csvCell).join(',');

const metricRows = (
  scope: 'total' | 'category',
  category: string,
  report: Omit<MediaCalibrationCategoryReport, 'category'>,
): string[] => {
  const rows = [
    row(scope, category, 'case_count', report.caseCount),
    row(scope, category, 'processed_count', report.processedCount),
    row(scope, category, 'undetermined_count', report.undeterminedCount),
    row(scope, category, 'mismatched_count', report.mismatchedCount),
    row(scope, category, 'false_positive_count', report.falsePositiveCount),
    row(scope, category, 'false_negative_count', report.falseNegativeCount),
  ];
  for (const decision of ['allow', 'review_required', 'reject'] as const) {
    rows.push(
      row(
        scope,
        category,
        `actual_${decision}`,
        report.actualDecisions[decision],
      ),
      row(
        scope,
        category,
        `expected_${decision}`,
        report.expectedDecisions[decision],
      ),
    );
  }
  for (const failure of MEDIA_CALIBRATION_FAILURE_KINDS) {
    rows.push(
      row(scope, category, `failure_${failure}`, report.failures[failure]),
    );
  }
  return rows;
};

export const renderMediaCalibrationCsv = (
  report: MediaCalibrationReport,
): string => {
  const lines = [row('scope', 'category', 'metric', 'value')];
  lines.push(
    ...metricRows('total', 'all', {
      caseCount: report.caseCount,
      processedCount: report.processedCount,
      undeterminedCount: report.undeterminedCount,
      mismatchedCount: report.mismatchedCount,
      falsePositiveCount: report.falsePositiveCount,
      falseNegativeCount: report.falseNegativeCount,
      actualDecisions: report.actualDecisions,
      expectedDecisions: report.expectedDecisions,
      failures: report.failures,
    }),
  );
  const byCategory = new Map(
    report.categories.map((category) => [category.category, category]),
  );
  for (const category of MEDIA_CALIBRATION_CATEGORIES) {
    const categoryReport = byCategory.get(category);
    if (!categoryReport) throw new Error('Missing calibration category report');
    lines.push(...metricRows('category', category, categoryReport));
  }
  return `${lines.join('\n')}\n`;
};
