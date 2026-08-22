import {
  classifyChangedFiles,
  getChangedFiles,
  loadProjectGraph,
  parseCommonArgs,
  resolveBaseRef,
} from './agent-toolkit.mjs';

const argv = process.argv.slice(2);
const options = parseCommonArgs(argv);
const root = process.cwd();
const graph = loadProjectGraph(root);
const changedOnly = argv.includes('--changed');
const dot = argv.includes('--dot');
const baseRef = resolveBaseRef(graph, options.base, root);
const files = options.files ?? getChangedFiles({ root, baseRef });
const impact = classifyChangedFiles(graph, files);
const selected = changedOnly
  ? new Set(impact.relatedNodes.inspect)
  : new Set(graph.nodes.map((node) => node.id));
const nodes = graph.nodes.filter((node) => selected.has(node.id));
const edges = graph.edges.filter(
  (edge) => selected.has(edge.from) && selected.has(edge.to),
);

if (options.json) {
  console.log(
    JSON.stringify({ baseRef, changedFiles: files, nodes, edges }, null, 2),
  );
} else if (dot) {
  console.log('digraph backend_agent_graph {');
  for (const node of nodes) {
    console.log(
      `  "${node.id}" [label="${node.label.replaceAll('"', '\\"')}"];`,
    );
  }
  for (const edge of edges) console.log(`  "${edge.from}" -> "${edge.to}";`);
  console.log('}');
} else {
  console.log(
    `Backend dependency graph${changedOnly ? ' (changed neighborhood)' : ''}`,
  );
  for (const node of nodes) {
    console.log(`- ${node.id}: ${node.label}`);
    console.log(`  authority: ${node.authority}`);
    if ((node.gates ?? []).length > 0)
      console.log(`  gates: ${node.gates.join(', ')}`);
  }
  if (edges.length > 0) {
    console.log('Edges:');
    for (const edge of edges) console.log(`- ${edge.from} -> ${edge.to}`);
  }
}
