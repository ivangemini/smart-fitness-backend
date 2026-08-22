import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadProjectGraph, validateProjectGraph } from './agent-toolkit.mjs';

const root = process.cwd();
const maxLines = 500;
const requiredFiles = [
  'README.md',
  'package.json',
  '.github/workflows/ci.yml',
  'config/agent-backend-graph.json',
  'docs/agent/README.md',
  'scripts/agent-toolkit.mjs',
  'scripts/agent-preflight.mjs',
  'scripts/agent-impact.mjs',
  'scripts/agent-graph.mjs',
  'scripts/agent-validate.mjs',
  'scripts/check-agent-navigation.mjs',
  'scripts/agent-toolkit.test.mjs',
];
const boundedFiles = requiredFiles.filter(
  (file) => !file.endsWith('.json') && !file.endsWith('.yml'),
);
const requiredGuideReferences = [
  'agent:preflight',
  'agent:impact',
  'agent:graph',
  'agent:validate',
  'config/agent-backend-graph.json',
];
const requiredReadmeReferences = [
  'docs/agent/README.md',
  'agent:preflight',
  'agent:impact',
  'agent:graph',
  'agent:validate',
];
const requiredPackageScripts = {
  'agent:check': 'node scripts/check-agent-navigation.mjs',
  'agent:preflight': 'node scripts/agent-preflight.mjs',
  'agent:impact': 'node scripts/agent-impact.mjs',
  'agent:graph': 'node scripts/agent-graph.mjs',
  'agent:validate': 'node scripts/agent-validate.mjs',
  'agent:tooling:test': 'vitest run scripts/agent-toolkit.test.mjs',
};
const failures = [];

const read = (relativePath) =>
  readFileSync(path.join(root, relativePath), 'utf8');

for (const relativePath of requiredFiles) {
  const target = path.join(root, relativePath);
  if (!existsSync(target)) {
    failures.push(
      `missing required backend agent entry point: ${relativePath}`,
    );
    continue;
  }
  if (!statSync(target).isFile())
    failures.push(`backend agent entry point is not a file: ${relativePath}`);
}

for (const relativePath of boundedFiles) {
  const target = path.join(root, relativePath);
  if (!existsSync(target)) continue;
  const content = read(relativePath);
  const lines = content.length === 0 ? 0 : content.split(/\r?\n/u).length;
  if (lines > maxLines)
    failures.push(`${relativePath} has ${lines} lines; maximum is ${maxLines}`);
}

if (existsSync(path.join(root, 'docs/agent/README.md'))) {
  const guide = read('docs/agent/README.md');
  for (const reference of requiredGuideReferences) {
    if (!guide.includes(reference))
      failures.push(`docs/agent/README.md must reference ${reference}`);
  }
}

if (existsSync(path.join(root, 'README.md'))) {
  const readme = read('README.md');
  for (const reference of requiredReadmeReferences) {
    if (!readme.includes(reference))
      failures.push(`README.md must reference ${reference}`);
  }
}

if (existsSync(path.join(root, 'package.json'))) {
  try {
    const packageJson = JSON.parse(read('package.json'));
    for (const [name, expected] of Object.entries(requiredPackageScripts)) {
      if (packageJson.scripts?.[name] !== expected) {
        failures.push(`package.json script ${name} must equal: ${expected}`);
      }
    }
  } catch (error) {
    failures.push(
      `package.json could not be parsed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

if (existsSync(path.join(root, '.github/workflows/ci.yml'))) {
  const workflow = read('.github/workflows/ci.yml');
  if (!workflow.includes('Agent navigation integrity')) {
    failures.push(
      'Backend CI must include the Agent navigation integrity step',
    );
  }
  if (!workflow.includes('npm run agent:check')) {
    failures.push(
      'Backend CI Agent navigation integrity step must run npm run agent:check',
    );
  }
}

try {
  const graph = loadProjectGraph(root);
  validateProjectGraph(graph);
  const requiredNodeIds = [
    'app-composition',
    'auth',
    'sync',
    'coach',
    'labs',
    'social',
    'knowledge',
    'privacy',
    'repositories',
    'schema-db',
    'admin',
    'release-ci',
  ];
  const ids = new Set(graph.nodes.map((node) => node.id));
  for (const id of requiredNodeIds) {
    if (!ids.has(id))
      failures.push(`backend agent graph is missing required node ${id}`);
  }
  const postgresNodes = graph.nodes.filter((node) =>
    (node.changeClasses ?? []).includes('postgres-sensitive'),
  );
  for (const node of postgresNodes) {
    if (
      !(node.gates ?? []).includes('Backend PostgreSQL CI') &&
      node.id !== 'account-deletion'
    ) {
      failures.push(
        `postgres-sensitive node ${node.id} must require Backend PostgreSQL CI`,
      );
    }
  }
  const admin = graph.nodes.find((node) => node.id === 'admin');
  if (!admin?.deploymentBoundary)
    failures.push(
      'admin graph node must preserve an explicit deployment boundary',
    );
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
}

if (failures.length > 0) {
  console.error('Backend agent navigation integrity check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `Backend agent navigation integrity passed (${requiredFiles.length} entry points, ${Object.keys(requiredPackageScripts).length} commands).`,
);
