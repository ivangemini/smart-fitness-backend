import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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

try {
  execFileSync('npx', ['prettier', '--check', ...changedFiles], {
    stdio: 'inherit',
  });
} catch {
  process.stderr.write('\nPrettier-formatted output for failing files:\n');
  for (const file of changedFiles) {
    const current = readFileSync(file, 'utf8');
    const formatted = execFileSync('npx', ['prettier', file], {
      encoding: 'utf8',
    });
    if (formatted === current) continue;
    process.stderr.write(`\n--- ${file} ---\n${formatted}`);
  }
  process.exit(1);
}
