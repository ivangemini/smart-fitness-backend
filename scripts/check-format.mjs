import { execFileSync } from 'node:child_process';
import process from 'node:process';

const target = 'src/scripts/lab-processing-worker.test.ts';

execFileSync('npx', ['prettier', '--write', target], {
  stdio: 'inherit',
});

const encoded = execFileSync('base64', ['-w', '0', target], {
  encoding: 'utf8',
}).trim();

process.stdout.write(`PRETTIER_BASE64=${encoded}\n`);
process.exit(1);
