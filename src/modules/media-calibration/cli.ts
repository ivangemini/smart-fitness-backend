import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../media-moderation/index.js';
import type { MediaCalibrationCorpus } from './filesystem.js';
import type { MediaCalibrationOutputPaths } from './output.js';
import {
  MediaCalibrationAbortedError,
  runMediaCalibration,
  type MediaCalibrationRunnerOptions,
} from './runner.js';

export const MEDIA_CALIBRATION_PROCESS_SCHEMA_VERSION = 1 as const;

export const MEDIA_CALIBRATION_PROCESS_EXIT_CODES = {
  completed: 0,
  invalid_arguments: 2,
  unavailable: 3,
  failed: 4,
  interrupted: 5,
} as const;

export type MediaCalibrationCliArguments = {
  corpusRoot: string;
  manifestPath: string;
  jsonOutput: string;
  csvOutput?: string;
};

export type MediaCalibrationProcessOutcome =
  | 'completed'
  | 'invalid_arguments'
  | 'unavailable'
  | 'failed'
  | 'interrupted';

export type MediaCalibrationProcessResult = {
  schemaVersion: typeof MEDIA_CALIBRATION_PROCESS_SCHEMA_VERSION;
  outcome: MediaCalibrationProcessOutcome;
  caseCount: number;
  processedCount: number;
  undeterminedCount: number;
  mismatchedCount: number;
};

export type MediaCalibrationCliDependencies = {
  classifier?: MediaClassifierProvider;
  ocr?: MediaOcrProvider;
  loadCorpus(input: {
    corpusRoot: string;
    manifestPath: string;
  }): Promise<MediaCalibrationCorpus>;
  moderateOcrText(text: string): ReturnType<
    MediaCalibrationCorpus['readImage']
  > extends never
    ? never
    : Promise<import('../content-moderation/contracts.js').ContentModerationOutcome>;
  writeReports(
    report: Awaited<ReturnType<typeof runMediaCalibration>>,
    paths: MediaCalibrationOutputPaths,
  ): Promise<void>;
  runnerOptions: MediaCalibrationRunnerOptions;
};

const emptyResult = (
  outcome: Exclude<MediaCalibrationProcessOutcome, 'completed'>,
): MediaCalibrationProcessResult => ({
  schemaVersion: MEDIA_CALIBRATION_PROCESS_SCHEMA_VERSION,
  outcome,
  caseCount: 0,
  processedCount: 0,
  undeterminedCount: 0,
  mismatchedCount: 0,
});

const argumentMap = {
  '--corpus-root': 'corpusRoot',
  '--manifest': 'manifestPath',
  '--json-output': 'jsonOutput',
  '--csv-output': 'csvOutput',
} as const;

export const parseMediaCalibrationCliArguments = (
  argv: string[],
): MediaCalibrationCliArguments => {
  const parsed: Partial<MediaCalibrationCliArguments> = {};
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    const field = flag ? argumentMap[flag as keyof typeof argumentMap] : undefined;
    if (
      !field ||
      value === undefined ||
      !value.trim() ||
      value.startsWith('--') ||
      parsed[field] !== undefined
    ) {
      throw new Error('Invalid media calibration arguments');
    }
    parsed[field] = value;
  }
  if (
    argv.length % 2 !== 0 ||
    !parsed.corpusRoot ||
    !parsed.manifestPath ||
    !parsed.jsonOutput
  ) {
    throw new Error('Invalid media calibration arguments');
  }
  return parsed as MediaCalibrationCliArguments;
};

export const renderMediaCalibrationProcessResult = (
  result: MediaCalibrationProcessResult,
): string => `${JSON.stringify(result)}\n`;

export const executeMediaCalibrationCli = async (
  argv: string[],
  dependencies: MediaCalibrationCliDependencies,
): Promise<{
  exitCode: number;
  result: MediaCalibrationProcessResult;
}> => {
  let args: MediaCalibrationCliArguments;
  try {
    args = parseMediaCalibrationCliArguments(argv);
  } catch {
    return {
      exitCode: MEDIA_CALIBRATION_PROCESS_EXIT_CODES.invalid_arguments,
      result: emptyResult('invalid_arguments'),
    };
  }

  if (!dependencies.classifier || !dependencies.ocr) {
    return {
      exitCode: MEDIA_CALIBRATION_PROCESS_EXIT_CODES.unavailable,
      result: emptyResult('unavailable'),
    };
  }

  try {
    const corpus = await dependencies.loadCorpus({
      corpusRoot: args.corpusRoot,
      manifestPath: args.manifestPath,
    });
    const report = await runMediaCalibration(
      corpus.manifest,
      {
        classifier: dependencies.classifier,
        ocr: dependencies.ocr,
        readImage: corpus.readImage,
        moderateOcrText: dependencies.moderateOcrText,
      },
      dependencies.runnerOptions,
    );
    await dependencies.writeReports(report, {
      jsonOutput: args.jsonOutput,
      ...(args.csvOutput ? { csvOutput: args.csvOutput } : {}),
    });
    return {
      exitCode: MEDIA_CALIBRATION_PROCESS_EXIT_CODES.completed,
      result: {
        schemaVersion: MEDIA_CALIBRATION_PROCESS_SCHEMA_VERSION,
        outcome: 'completed',
        caseCount: report.caseCount,
        processedCount: report.processedCount,
        undeterminedCount: report.undeterminedCount,
        mismatchedCount: report.mismatchedCount,
      },
    };
  } catch (error) {
    const interrupted = error instanceof MediaCalibrationAbortedError;
    return {
      exitCode: interrupted
        ? MEDIA_CALIBRATION_PROCESS_EXIT_CODES.interrupted
        : MEDIA_CALIBRATION_PROCESS_EXIT_CODES.failed,
      result: emptyResult(interrupted ? 'interrupted' : 'failed'),
    };
  }
};
