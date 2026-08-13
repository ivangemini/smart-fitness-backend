import type { LabInterpretationContext } from '../../modules/labs/interpretation-context.js';
import {
  validateLabInterpretationOutput,
  type LabInterpretationOutput,
} from '../../modules/labs/interpretation-output-contract.js';
import type { LabInterpretationRunRepository } from '../../repositories/lab-interpretation-run-repository.js';
import type { LabInterpretationContextService } from './lab-interpretation-context-service.js';

export type LabInterpretationExecution = {
  provider: string;
  model: string;
  output: LabInterpretationOutput;
  latencyMs: number;
  usage?: { inputTokens?: number; outputTokens?: number };
};

export interface LabInterpretationExecutionProvider {
  generate(
    context: LabInterpretationContext,
  ): Promise<LabInterpretationExecution>;
}

export class LabInterpretationOrchestrator {
  constructor(
    private readonly dependencies: {
      context: Pick<LabInterpretationContextService, 'build'>;
      audit: Pick<LabInterpretationRunRepository, 'start' | 'succeed' | 'fail'>;
      provider: LabInterpretationExecutionProvider;
      now?: () => Date;
    },
  ) {}

  async run(input: { userId: string; documentId: string }) {
    const now = this.dependencies.now ?? (() => new Date());
    const context = await this.dependencies.context.build(input);
    const run = await this.dependencies.audit.start({
      userId: input.userId,
      documentId: context.current.documentId,
      contextVersion: context.version,
      inputMarkerCount: context.current.results.length,
      previousDocumentId: context.previous?.documentId ?? null,
      now: now(),
    });

    try {
      const execution = await this.dependencies.provider.generate(context);
      const output = validateLabInterpretationOutput(execution.output, context);
      await this.dependencies.audit.succeed({
        runId: run.id,
        userId: input.userId,
        provider: execution.provider,
        model: execution.model,
        outputVersion: output.version,
        findingCount: output.findings.length,
        latencyMs: execution.latencyMs,
        ...(execution.usage?.inputTokens === undefined
          ? {}
          : { inputTokens: execution.usage.inputTokens }),
        ...(execution.usage?.outputTokens === undefined
          ? {}
          : { outputTokens: execution.usage.outputTokens }),
        now: now(),
      });
      return { runId: run.id, contextVersion: context.version, output };
    } catch (error) {
      const code =
        error instanceof Error ? error.name.slice(0, 80) : 'UNKNOWN_ERROR';
      await this.dependencies.audit.fail({
        runId: run.id,
        userId: input.userId,
        errorCode: code || 'UNKNOWN_ERROR',
        now: now(),
      });
      throw error;
    }
  }
}
