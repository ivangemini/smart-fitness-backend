import type { LabInterpretationExecutionProvider } from '../../services/labs/lab-interpretation-orchestrator.js';

export type LabInterpretationCapability = {
  available: boolean;
  provider: LabInterpretationExecutionProvider | null;
};

export function createLabInterpretationCapability(
  provider?: LabInterpretationExecutionProvider,
): LabInterpretationCapability {
  return provider
    ? { available: true, provider }
    : { available: false, provider: null };
}
