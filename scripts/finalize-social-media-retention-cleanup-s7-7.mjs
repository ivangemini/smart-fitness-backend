import { readFile, rm, writeFile } from 'node:fs/promises';

const replaceExact = (content, before, after, path) => {
  if (!content.includes(before)) {
    throw new Error(`Missing patch anchor in ${path}: ${before}`);
  }
  return content.replace(before, after);
};

const patchFile = async (path, patch) =>
  writeFile(path, patch(await readFile(path, 'utf8')));

await patchFile('src/schema/index.ts', (source) => {
  let next = replaceExact(
    source,
    "export * from './social-media-assets.js';\nexport * from './social-media-review-actions.js';",
    "export * from './social-media-assets.js';\nexport * from './social-media-cleanup-operations.js';\nexport * from './social-media-review-actions.js';",
    'src/schema/index.ts',
  );
  next = replaceExact(
    next,
    "import { socialMediaAssets } from './social-media-assets.js';\nimport { socialMediaReviewActions } from './social-media-review-actions.js';",
    "import { socialMediaAssets } from './social-media-assets.js';\nimport {\n  socialMediaCleanupEvents,\n  socialMediaCleanupOperations,\n  socialMediaLegalHolds,\n} from './social-media-cleanup-operations.js';\nimport { socialMediaReviewActions } from './social-media-review-actions.js';",
    'src/schema/index.ts',
  );
  return replaceExact(
    next,
    '  socialMediaAssets,\n  socialMediaReviewActions,',
    '  socialMediaAssets,\n  socialMediaCleanupEvents,\n  socialMediaCleanupOperations,\n  socialMediaLegalHolds,\n  socialMediaReviewActions,',
    'src/schema/index.ts',
  );
});

await patchFile('tests/helpers/expected-public-tables.ts', (source) =>
  replaceExact(
    source,
    "  'social_media_assets',\n  'social_media_review_actions',",
    "  'social_media_assets',\n  'social_media_cleanup_events',\n  'social_media_cleanup_operations',\n  'social_media_legal_holds',\n  'social_media_review_actions',",
    'tests/helpers/expected-public-tables.ts',
  ),
);

await patchFile('tests/schema.test.ts', (source) =>
  replaceExact(
    source,
    "      'socialMediaAssets',\n      'socialMediaReviewActions',",
    "      'socialMediaAssets',\n      'socialMediaCleanupEvents',\n      'socialMediaCleanupOperations',\n      'socialMediaLegalHolds',\n      'socialMediaReviewActions',",
    'tests/schema.test.ts',
  ),
);

await patchFile('src/db/migrations/meta/_journal.json', (source) => {
  const journal = JSON.parse(source);
  if (
    !journal.entries.some(
      (entry) => entry.tag === '0033_social_media_retention_cleanup',
    )
  ) {
    journal.entries.push({
      idx: 33,
      version: '7',
      when: 1785660600000,
      tag: '0033_social_media_retention_cleanup',
      breakpoints: true,
    });
  }
  return `${JSON.stringify(journal, null, 2)}\n`;
});

await patchFile('.github/workflows/ci.yml', (source) => {
  let next = replaceExact(
    source,
    '          tests/social-media-review-evidence-migration.test.ts\n          --maxWorkers=1',
    '          tests/social-media-review-evidence-migration.test.ts\n          tests/social-media-retention-cleanup-migration.test.ts\n          --maxWorkers=1',
    '.github/workflows/ci.yml',
  );
  return replaceExact(
    next,
    '          tests/social-media-review-evidence.test.ts\n          tests/social-managed-avatar-profile.test.ts',
    '          tests/social-media-review-evidence.test.ts\n          tests/social-media-retention-cleanup.test.ts\n          tests/social-managed-avatar-profile.test.ts',
    '.github/workflows/ci.yml',
  );
});

await rm('scripts/finalize-social-media-retention-cleanup-s7-7.mjs');
await rm('.github/workflows/finalize-social-media-retention-cleanup-s7-7.yml');
