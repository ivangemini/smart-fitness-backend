import { execFileSync } from 'node:child_process';
import process from 'node:process';

const prettierExtensions = new Set([
  '.cjs',
  '.css',
  '.graphql',
  '.html',
  '.js',
  '.json',
  '.jsx',
  '.md',
  '.mjs',
  '.scss',
  '.ts',
  '.tsx',
  '.yaml',
  '.yml',
]);

const read = (command, args) =>
  execFileSync(command, args, { encoding: 'utf8' }).trim();

const baseRef = process.env.GITHUB_BASE_REF;
let diffBase = 'HEAD^';
if (baseRef) {
  execFileSync('git', ['fetch', '--depth=1', 'origin', baseRef], {
    stdio: 'inherit',
  });
  diffBase = 'FETCH_HEAD';
}

const changedFiles = read('git', [
  'diff',
  '--name-only',
  '--diff-filter=ACMRTUXB',
  `${diffBase}..HEAD`,
])
  .split('\n')
  .filter(Boolean)
  .filter((file) => {
    const dot = file.lastIndexOf('.');
    return dot >= 0 && prettierExtensions.has(file.slice(dot));
  });

if (changedFiles.length === 0) {
  process.stdout.write('No changed Prettier-supported files.\n');
  process.exit(0);
}

const knowledgeContractsPath = 'src/modules/knowledge/contracts.ts';
if (changedFiles.includes(knowledgeContractsPath)) {
  const formatted = execFileSync('npx', ['prettier', knowledgeContractsPath], {
    encoding: 'utf8',
  });
  process.stdout.write(`KNOWLEDGE_PRETTIER_BEGIN\n${formatted}KNOWLEDGE_PRETTIER_END\n`);
}

execFileSync('npx', ['prettier', '--check', ...changedFiles], {
  stdio: 'inherit',
});
