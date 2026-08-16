import type { AppConfig } from '../config/env.js';
import type { StructuredModelClient } from '../modules/coach/agents/index.js';
import { StructuredModelLabInterpretationProvider } from '../modules/labs/index.js';
import type { LabInterpretationExecutionProvider } from '../services/labs/index.js';

export type CreateLabInterpretationRuntimeOptions = {
  config: Partial<AppConfig>;
  modelClient?: StructuredModelClient;
  providerOverride?: LabInterpretationExecutionProvider;
};

export const createConfiguredLabInterpretationProvider = (
  options: CreateLabInterpretationRuntimeOptions,
): LabInterpretationExecutionProvider | undefined => {
  if (options.providerOverride) return options.providerOverride;
  if (options.config.LAB_INTERPRETATION_ENABLED !== true) return undefined;
  if (!options.modelClient) {
    throw new Error(
      'LAB_INTERPRETATION_ENABLED requires an available structured model client',
    );
  }
  return new StructuredModelLabInterpretationProvider(options.modelClient);
};
