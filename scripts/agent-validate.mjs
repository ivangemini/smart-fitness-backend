import {
  classifyChangedFiles,
  commandLabel,
  getChangedFiles,
  loadProjectGraph,
  parseCommonArgs,
  resolveBaseRef,
  run,
} from './agent-toolkit.mjs';

const argv = process.argv.slice(2);
const common = parseCommonArgs(argv);
const planOnly = argv.includes('--plan') || common.json;
const full = argv.includes('--full');
const root = process.cwd();
const graph = loadProjectGraph(root);
const baseRef = resolveBaseRef(graph, common.base, root);
const files = common.files ?? getChangedFiles({ root, baseRef });
const impact = classifyChangedFiles(graph, files);

if (impact.unmatchedFiles.length > 0 && !full) {
  console.error(
    `Targeted validation is blocked by unmatched paths: ${impact.unmatchedFiles.join(', ')}. Update the graph or rerun with --full.`,
  );
  process.exit(2);
}

const profileOrder = [
  'agent-tooling-tests',
  'lint',
  'format',
  'build',
  'tests',
];
const selected = new Set(impact.validationProfiles);
selected.add('agent-tooling-tests');
if (full) for (const id of profileOrder) selected.add(id);

const profiles = profileOrder
  .filter((id) => selected.has(id))
  .map((id) => ({ id, ...graph.validationProfiles[id] }))
  .filter((profile) => profile.command);

const plan = {
  schemaVersion: 1,
  baseRef,
  changedFiles: files,
  impact,
  full,
  profiles: profiles.map((profile) => ({
    id: profile.id,
    label: profile.label,
    command: commandLabel(profile),
  })),
  authoritativeGates: impact.authoritativeGates,
  deploymentBoundaries: impact.deploymentBoundaries,
};

if (common.json || planOnly) {
  if (common.json) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(
      `Backend validation plan (${files.length} changed files, base ${baseRef ?? 'unresolved'})`,
    );
    for (const profile of plan.profiles)
      console.log(`- ${profile.label}: ${profile.command}`);
    console.log(
      `- Authoritative gates: ${plan.authoritativeGates.join(', ') || 'none'}`,
    );
    for (const boundary of plan.deploymentBoundaries)
      console.log(`- Deployment boundary: ${boundary}`);
  }
  if (planOnly) process.exit(0);
}

for (const profile of profiles) {
  console.log(`\n== ${profile.label} ==`);
  const result = run(profile.command, profile.args ?? [], {
    cwd: root,
    inherit: true,
  });
  if (!result.ok) {
    console.error(`${profile.label} failed.`);
    process.exit(result.status ?? 1);
  }
}

console.log('\nLocal backend validation passed.');
if (impact.authoritativeGates.length > 0) {
  console.log(
    `Authoritative merge gates still required: ${impact.authoritativeGates.join(', ')}.`,
  );
}
if (impact.deploymentBoundaries.length > 0) {
  for (const boundary of impact.deploymentBoundaries)
    console.log(`Deployment boundary: ${boundary}`);
}
