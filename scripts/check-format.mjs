import { execFileSync } from 'node:child_process';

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

const run = (command, args) =>
  execFileSync(command, args, { encoding: 'utf8' }).trim();

const baseRef = process.env.GITHUB_BASE_REF
  ? `origin/${process.env.GITHUB_BASE_REF}`
  : 'HEAD^';

const changedFiles = run('git', [
  'diff',
  '--name-only',
  '--diff-filter=ACMRTUXB',
  `${baseRef}...HEAD`,
])
  .split('\n')
  .filter(Boolean)
  .filter((file) => {
    const dot = file.lastIndexOf('.');
    return dot >= 0 && prettierExtensions.has(file.slice(dot));
  });

if (changedFiles.length === 0) {
  console.log('No changed Prettier-supported files.');
  process.exit(0);
}

console.log(`Checking formatting for ${changedFiles.length} changed files.`);
execFileSync('npx', ['prettier', '--check', ...changedFiles], {
  stdio: 'inherit',
});
