import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { runStagingSmoke } from '../operations/staging-smoke-runner.js';

const readRequiredArgument = (name: string): string => {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing required argument ${name}`);
  }
  return value;
};

const main = async (): Promise<void> => {
  const planPath = resolve(readRequiredArgument('--plan'));
  const evidencePath = resolve(readRequiredArgument('--evidence'));
  const confirmation = readRequiredArgument('--confirm');
  const rawPlan = JSON.parse(await readFile(planPath, 'utf8')) as unknown;
  const evidence = await runStagingSmoke({ plan: rawPlan, confirmation });

  await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  });

  process.stdout.write(
    `${JSON.stringify({
      schemaVersion: evidence.schemaVersion,
      targetEnvironment: evidence.targetEnvironment,
      outcome: evidence.outcome,
      completedSteps: evidence.steps.length,
      evidencePath,
    })}\n`,
  );

  if (evidence.outcome !== 'passed') process.exitCode = 1;
};

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : 'unknown staging smoke failure';
  process.stderr.write(
    `${JSON.stringify({ outcome: 'failed', error: message })}\n`,
  );
  process.exitCode = 1;
});
