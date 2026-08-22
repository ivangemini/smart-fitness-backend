import {
  classifyChangedFiles,
  formatImpact,
  getChangedFiles,
  loadProjectGraph,
  parseCommonArgs,
  resolveBaseRef,
} from './agent-toolkit.mjs';

const options = parseCommonArgs(process.argv.slice(2));
const root = process.cwd();
const graph = loadProjectGraph(root);
const baseRef = resolveBaseRef(graph, options.base, root);
const files = options.files ?? getChangedFiles({ root, baseRef });
const impact = classifyChangedFiles(graph, files);

if (options.json) {
  console.log(JSON.stringify({ baseRef, ...impact }, null, 2));
} else {
  console.log(`Backend impact (base ${baseRef ?? 'unresolved'})`);
  console.log(formatImpact(graph, impact));
}

if (impact.unmatchedFiles.length > 0) process.exitCode = 2;
