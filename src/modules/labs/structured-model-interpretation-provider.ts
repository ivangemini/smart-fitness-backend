import type { StructuredModelClient } from '../coach/agents/structured-model-client.js';
import type { LabInterpretationContext } from './interpretation-context.js';
import type { LabInterpretationOutput } from './interpretation-output-contract.js';
import type {
  LabInterpretationExecution,
  LabInterpretationExecutionProvider,
} from '../../services/labs/lab-interpretation-orchestrator.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const attachTransportProvenance = (
  value: unknown,
  provider: string,
  model: string,
): LabInterpretationOutput => {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !Array.isArray(value.findings)
  ) {
    throw new Error('LAB_INTERPRETATION_OUTPUT_INVALID');
  }
  return {
    ...value,
    version: 1,
    provider,
    model,
    findings: value.findings,
  } as unknown as LabInterpretationOutput;
};

export class StructuredModelLabInterpretationProvider implements LabInterpretationExecutionProvider {
  constructor(private readonly client: StructuredModelClient) {}

  async generate(
    context: LabInterpretationContext,
  ): Promise<LabInterpretationExecution> {
    const response = await this.client.generateStructured({
      agentName: 'labs_interpretation',
      schemaVersion: 'labs-interpretation-output-v1',
      promptVersion: 'labs-interpretation-v1',
      systemPrompt:
        'Return bounded structured explanatory findings grounded only in the supplied laboratory context. Preserve provenance references. Do not invent markers or documents.',
      input: { context },
      attempt: 1,
      validationIssues: [],
    });
    return {
      provider: response.provider,
      model: response.model,
      output: attachTransportProvenance(
        response.output,
        response.provider,
        response.model,
      ),
      latencyMs: response.latencyMs,
      ...(response.usage === undefined ? {} : { usage: response.usage }),
    };
  }
}
