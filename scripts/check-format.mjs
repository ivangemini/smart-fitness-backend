import { execFileSync } from 'node:child_process';

// One-shot exact-path diagnostic trigger for PR #310.
const files = [
  'admin-console/app/(console)/ai/page.tsx',
  'admin-console/app/(console)/catalog/page.tsx',
  'admin-console/app/(console)/knowledge/page.tsx',
  'admin-console/app/(console)/labs/page.tsx',
  'admin-console/app/(console)/operations/page.tsx',
  'admin-console/app/(console)/product/page.tsx',
  'admin-console/app/(console)/reliability/page.tsx',
  'admin-console/app/(console)/users/[userId]/page.tsx',
  'admin-console/app/(console)/users/page.tsx',
  'admin-console/lib/admin-types.ts',
  'src/repositories/admin-catalog.ts',
  'src/repositories/admin-operations.ts',
  'src/routes/admin/index.ts',
  'tests/admin-contracts.test.ts',
  'tests/admin-product-analytics-contract.test.ts',
];

try {
  execFileSync('npx', ['prettier', '--check', ...files], {
    stdio: 'inherit',
  });
} catch (error) {
  execFileSync('npx', ['prettier', '--write', ...files], {
    stdio: 'inherit',
  });
  execFileSync('git', ['diff', '--', ...files], { stdio: 'inherit' });
  throw error;
}
