import console from 'node:console';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const workflowDirectory = path.resolve('.github/workflows');
const allowedWorkflows = [
  'account-deletion-receipt-ci.yml',
  'admin-deploy.yml',
  'ci.yml',
  'coach-model-smoke.yml',
  'postgres-ci.yml',
].sort();

const entries = await readdir(workflowDirectory, { withFileTypes: true });
const workflowFiles = entries
  .filter((entry) => entry.isFile() && /\.ya?ml$/i.test(entry.name))
  .map((entry) => entry.name)
  .sort();

const unexpected = workflowFiles.filter(
  (file) => !allowedWorkflows.includes(file),
);
const missing = allowedWorkflows.filter(
  (file) => !workflowFiles.includes(file),
);

if (unexpected.length > 0 || missing.length > 0) {
  console.error('GitHub Actions workflow policy violation.');

  if (unexpected.length > 0) {
    console.error(`Unexpected workflow files: ${unexpected.join(', ')}`);
  }

  if (missing.length > 0) {
    console.error(`Missing permanent workflow files: ${missing.join(', ')}`);
  }

  console.error(
    'Do not add per-task agent/fix/apply/export/temp workflows. Reuse a permanent workflow or run the task outside GitHub Actions.',
  );
  process.exit(1);
}

console.log(
  `Workflow policy OK: ${workflowFiles.length} permanent workflow files.`,
);
