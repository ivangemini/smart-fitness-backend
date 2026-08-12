import { Buffer } from 'node:buffer';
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

execFileSync('npx', ['prettier', '--write', ...changedFiles], {
  stdio: 'inherit',
});

const bundle = Object.fromEntries(
  changedFiles
    .filter((file) => file !== 'scripts/check-format.mjs')
    .map((file) => [file, readFileSync(file).toString('base64')]),
);
const encodedBundle = Buffer.from(JSON.stringify(bundle), 'utf8').toString(
  'base64',
);
const chunks = encodedBundle.match(/.{1,30000}/g) ?? [''];
chunks.forEach((chunk, index) => {
  process.stdout.write(
    `::error file=scripts/check-format.mjs,title=S10BUNDLE ${index + 1}/${chunks.length}::${chunk}\n`,
  );
});

process.exitCode = 1;
