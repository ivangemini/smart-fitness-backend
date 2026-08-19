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

execFileSync('npx', ['prettier', '--write', ...changedFiles], {
  stdio: 'inherit',
});

execFileSync('git', ['diff', '--', ...changedFiles], {
  stdio: 'inherit',
});

for (const file of [
  'src/modules/knowledge/editorial-contracts.ts',
  'src/modules/knowledge/editorial-orchestrator.test.ts',
  'src/modules/knowledge/editorial-readiness.ts',
]) {
  process.stdout.write(`\n===== FORMATTED ${file} =====\n`);
  process.stdout.write(read('cat', [file]));
  process.stdout.write(`\n===== END ${file} =====\n`);
}

process.exit(1);
