import type { ContentModerationOutcome } from '../content-moderation/contracts.js';
import {
  decideMediaModeration,
  type MediaClassifierProvider,
  type MediaModerationDecision,
  type MediaOcrProvider,
} from '../media-moderation/index.js';
import {
  runMediaClassifier,
  runMediaOcr,
  type ProviderRun,
  type ProviderRunnerOptions,
} from '../../services/social-media-moderation/provider-runner.js';
import {
  MEDIA_CALIBRATION_CATEGORIES,
  MEDIA_CALIBRATION_REPORT_SCHEMA_VERSION,
  emptyMediaCalibrationDecisionCounts,
  emptyMediaCalibrationFailureCounts,
  mediaCalibrationManifestSchema,
  type MediaCalibrationCase,
  type MediaCalibrationCategory,
  type MediaCalibrationCategoryReport,
  type MediaCalibrationFailureCounts,
  type MediaCalibrationFailureKind,
  type MediaCalibrationManifest,
  type MediaCalibrationReport,
} from './contracts.js';

export class MediaCalibrationAbortedError extends Error {
  constructor() {
    super('Media calibration was interrupted');
    this.name = 'MediaCalibrationAbortedError';
  }
}

export type MediaCalibrationImage = {
  image: Buffer;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
};

export type MediaCalibrationDependencies = {
  classifier: MediaClassifierProvider;
  ocr: MediaOcrProvider;
  readImage(input: {
    imagePath: string;
    assetType: MediaCalibrationCase['assetType'];
  }): Promise<MediaCalibrationImage>;
  moderateOcrText(text: string): Promise<ContentModerationOutcome>;
};

export type MediaCalibrationRunnerOptions = {
  classifier: ProviderRunnerOptions;
  ocr: ProviderRunnerOptions;
  signal?: AbortSignal;
};

type MutableReport = Omit<MediaCalibrationCategoryReport, 'category'>;

const createMutableReport = (): MutableReport => ({
  caseCount: 0,
  processedCount: 0,
  undeterminedCount: 0,
  mismatchedCount: 0,
  falsePositiveCount: 0,
  falseNegativeCount: 0,
  actualDecisions: emptyMediaCalibrationDecisionCounts(),
  expectedDecisions: emptyMediaCalibrationDecisionCounts(),
  failures: emptyMediaCalibrationFailureCounts(),
});

const addFailure = (
  reports: MutableReport[],
  failure: MediaCalibrationFailureKind,
): void => {
  for (const report of reports) report.failures[failure] += 1;
};

const classifyProviderFailure = (
  prefix: 'classifier' | 'ocr',
  run: ProviderRun<unknown>,
): MediaCalibrationFailureKind | null => {
  if (run.status === 'completed') return null;
  if (run.failureCode.endsWith('_unavailable')) return `${prefix}_unavailable`;
  if (run.failureCode.endsWith('_timeout')) return `${prefix}_timeout`;
  if (run.failureCode.endsWith('_invalid_result')) return `${prefix}_invalid`;
  return `${prefix}_failed`;
};

const classifyTextFailure = (
  outcome: ContentModerationOutcome,
): MediaCalibrationFailureKind | null => {
  if (outcome.terminalState === 'completed') return null;
  if (outcome.terminalState === 'unavailable') return 'text_unavailable';
  if (outcome.terminalState === 'timeout') return 'text_timeout';
  if (outcome.terminalState === 'invalid_result') return 'text_invalid';
  return 'text_failed';
};

const recordExpected = (
  reports: MutableReport[],
  expected: MediaModerationDecision,
): void => {
  for (const report of reports) {
    report.caseCount += 1;
    report.expectedDecisions[expected] += 1;
  }
};

const recordUndetermined = (reports: MutableReport[]): void => {
  for (const report of reports) {
    report.undeterminedCount += 1;
    report.mismatchedCount += 1;
  }
};

const recordDecision = (
  reports: MutableReport[],
  expected: MediaModerationDecision,
  actual: MediaModerationDecision,
): void => {
  for (const report of reports) {
    report.processedCount += 1;
    report.actualDecisions[actual] += 1;
    if (actual !== expected) report.mismatchedCount += 1;
    if (expected === 'allow' && actual !== 'allow') {
      report.falsePositiveCount += 1;
    }
    if (expected === 'reject' && actual !== 'reject') {
      report.falseNegativeCount += 1;
    }
  }
};

const validateImage = (value: MediaCalibrationImage): boolean =>
  Buffer.isBuffer(value.image) &&
  value.image.length > 0 &&
  value.mimeType === 'image/jpeg' &&
  Number.isSafeInteger(value.width) &&
  value.width > 0 &&
  Number.isSafeInteger(value.height) &&
  value.height > 0;

const runCase = async (
  calibrationCase: MediaCalibrationCase,
  dependencies: MediaCalibrationDependencies,
  options: MediaCalibrationRunnerOptions,
  reports: MutableReport[],
): Promise<void> => {
  let image: MediaCalibrationImage;
  try {
    image = await dependencies.readImage({
      imagePath: calibrationCase.imagePath,
      assetType: calibrationCase.assetType,
    });
  } catch {
    addFailure(reports, 'input_failure');
    recordUndetermined(reports);
    return;
  }
  if (!validateImage(image)) {
    addFailure(reports, 'input_failure');
    recordUndetermined(reports);
    return;
  }

  const [classifier, ocr] = await Promise.all([
    runMediaClassifier(
      dependencies.classifier,
      {
        schemaVersion: 1,
        parserVersion: 1,
        policyVersion: 'social-image-v1',
        assetType: calibrationCase.assetType,
        ...image,
      },
      options.classifier,
    ),
    runMediaOcr(
      dependencies.ocr,
      {
        schemaVersion: 1,
        parserVersion: 1,
        ...image,
      },
      options.ocr,
    ),
  ]);

  const classifierFailure = classifyProviderFailure('classifier', classifier);
  const ocrFailure = classifyProviderFailure('ocr', ocr);
  if (classifierFailure) addFailure(reports, classifierFailure);
  if (ocrFailure) addFailure(reports, ocrFailure);
  if (classifier.status !== 'completed' || ocr.status !== 'completed') {
    recordUndetermined(reports);
    return;
  }

  let ocrOutcome: ContentModerationOutcome;
  try {
    ocrOutcome = await dependencies.moderateOcrText(ocr.output.text);
  } catch {
    addFailure(reports, 'text_failed');
    recordUndetermined(reports);
    return;
  }
  const textFailure = classifyTextFailure(ocrOutcome);
  if (textFailure) addFailure(reports, textFailure);

  const result = decideMediaModeration({
    classifier: classifier.output,
    ocrOutcome,
  });
  recordDecision(reports, calibrationCase.expectedDecision, result.decision);
};

const categoryIndex = new Map<MediaCalibrationCategory, number>(
  MEDIA_CALIBRATION_CATEGORIES.map((category, index) => [category, index]),
);

export const runMediaCalibration = async (
  manifestInput: MediaCalibrationManifest,
  dependencies: MediaCalibrationDependencies,
  options: MediaCalibrationRunnerOptions,
): Promise<MediaCalibrationReport> => {
  const manifest = mediaCalibrationManifestSchema.parse(manifestInput);
  const total = createMutableReport();
  const categories = MEDIA_CALIBRATION_CATEGORIES.map(() =>
    createMutableReport(),
  );

  for (const calibrationCase of manifest.cases) {
    if (options.signal?.aborted) throw new MediaCalibrationAbortedError();
    const index = categoryIndex.get(calibrationCase.category);
    if (index === undefined) throw new Error('Invalid calibration category');
    const category = categories[index];
    if (!category) throw new Error('Invalid calibration category');
    const reports = [total, category];
    recordExpected(reports, calibrationCase.expectedDecision);
    await runCase(calibrationCase, dependencies, options, reports);
  }

  return {
    schemaVersion: MEDIA_CALIBRATION_REPORT_SCHEMA_VERSION,
    manifestSchemaVersion: manifest.schemaVersion,
    ...total,
    categories: MEDIA_CALIBRATION_CATEGORIES.map((category, index) => ({
      category,
      ...(categories[index] ?? createMutableReport()),
    })),
  };
};

export const mergeMediaCalibrationFailureCounts = (
  target: MediaCalibrationFailureCounts,
  source: MediaCalibrationFailureCounts,
): void => {
  for (const key of Object.keys(source) as MediaCalibrationFailureKind[]) {
    target[key] += source[key];
  }
};
