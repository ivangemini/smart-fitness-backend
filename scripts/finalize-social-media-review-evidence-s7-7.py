from pathlib import Path

ci_path = Path('.github/workflows/ci.yml')
ci = ci_path.read_text()
old_migrations = '''          tests/social-media-review-migration.test.ts
          --maxWorkers=1 --no-file-parallelism'''
new_migrations = '''          tests/social-media-review-migration.test.ts
          tests/social-media-review-evidence-migration.test.ts
          --maxWorkers=1 --no-file-parallelism'''
if new_migrations not in ci:
    if ci.count(old_migrations) != 1:
        raise SystemExit('migration CI anchor mismatch')
    ci = ci.replace(old_migrations, new_migrations)

old_social = '''          tests/social-media-review.test.ts
          tests/social-managed-avatar-profile.test.ts'''
new_social = '''          tests/social-media-review.test.ts
          tests/social-media-appeals.test.ts
          tests/social-media-review-evidence.test.ts
          tests/social-managed-avatar-profile.test.ts'''
if new_social not in ci:
    if ci.count(old_social) != 1:
        raise SystemExit('Social API CI anchor mismatch')
    ci = ci.replace(old_social, new_social)
ci_path.write_text(ci)

Path('scripts/finalize-social-media-review-evidence-s7-7.py').unlink()
Path('.github/workflows/finalize-social-media-review-evidence-s7-7.yml').unlink()
