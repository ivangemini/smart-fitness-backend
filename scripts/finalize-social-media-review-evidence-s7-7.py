from pathlib import Path

ci_path = Path('.github/workflows/ci.yml')
ci = ci_path.read_text()
old_migrations = '''          tests/social-media-review-migration.test.ts
          --maxWorkers=1 --no-file-parallelism'''
new_migrations = '''          tests/social-media-review-migration.test.ts
          tests/social-media-review-evidence-migration.test.ts
          --maxWorkers=1 --no-file-parallelism'''
if ci.count(old_migrations) != 1:
    raise SystemExit('migration CI anchor mismatch')
ci = ci.replace(old_migrations, new_migrations)
old_social = '''          tests/social-media-review.test.ts
          tests/social-managed-avatar-profile.test.ts'''
new_social = '''          tests/social-media-review.test.ts
          tests/social-media-appeals.test.ts
          tests/social-media-review-evidence.test.ts
          tests/social-managed-avatar-profile.test.ts'''
if ci.count(old_social) != 1:
    raise SystemExit('Social API CI anchor mismatch')
ci_path.write_text(ci.replace(old_social, new_social))

service_path = Path('src/services/social-media-review/social-media-review-evidence-service.ts')
service = service_path.read_text()
old_import = '''  assertPrivateModerationMasterObjectKey,
  type PrivateObjectStorageProvider,
} from '../../modules/object-storage/index.js';'''
new_import = '''  assertPrivateModerationMasterObjectKey,
  type PrivateObjectStorageProvider,
  type PrivateStoredObject,
} from '../../modules/object-storage/index.js';'''
if service.count(old_import) != 1:
    raise SystemExit('evidence service import anchor mismatch')
service = service.replace(old_import, new_import)
if service.count('    let stored;') != 1:
    raise SystemExit('evidence service stored anchor mismatch')
service_path.write_text(service.replace('    let stored;', '    let stored: PrivateStoredObject | null;'))

cli_path = Path('src/scripts/social-media-review.ts')
cli = cli_path.read_text()
old_metadata = '''    const { body: _body, ...metadata } = evidence;
    return { evidence: { ...metadata, output: command.output } };'''
new_metadata = '''    return {
      evidence: {
        schemaVersion: evidence.schemaVersion,
        assetId: evidence.assetId,
        stateVersion: evidence.stateVersion,
        contentType: evidence.contentType,
        contentLength: evidence.contentLength,
        sha256: evidence.sha256,
        exportedAt: evidence.exportedAt,
        output: command.output,
      },
    };'''
if cli.count(old_metadata) != 1:
    raise SystemExit('CLI metadata anchor mismatch')
cli_path.write_text(cli.replace(old_metadata, new_metadata))

evidence_test_path = Path('tests/social-media-review-evidence.test.ts')
evidence_test = evidence_test_path.read_text()
evidence_test = evidence_test.replace(
    '  SocialMediaReviewEvidenceServiceError,\n',
    '',
)
evidence_test = evidence_test.replace(
    '.rejects.toMatchObject<Partial<SocialMediaReviewEvidenceServiceError>>(',
    '.rejects.toMatchObject(',
)
evidence_test_path.write_text(evidence_test)

cli_test_path = Path('tests/social-media-review-cli.test.ts')
cli_test = cli_test_path.read_text()
cli_test = cli_test.replace('  SocialMediaReviewCliError,\n', '')
cli_test = cli_test.replace(
    '.rejects.toMatchObject<Partial<SocialMediaReviewCliError>>(',
    '.rejects.toMatchObject(',
)
cli_test_path.write_text(cli_test)

Path('scripts/finalize-social-media-review-evidence-s7-7.py').unlink()
Path('.github/workflows/finalize-social-media-review-evidence-s7-7.yml').unlink()
