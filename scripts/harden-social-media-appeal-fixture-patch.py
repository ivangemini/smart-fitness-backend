from pathlib import Path

path = Path("scripts/apply-social-media-appeals-s7-7.py")
source = path.read_text()
old = '''# Typed asset fixtures.
fixture_files = [
    "src/services/social-media-moderation/social-media-moderation-worker.test-support.ts",
    "src/services/social-media-upload/social-media-upload-service.test.ts",
    "src/services/social-media/social-media-service.test.ts",
]
for name in fixture_files:
    path = Path(name)
    source = path.read_text()
    anchor = "  manualReviewedAt: null,\\n  processingToken: null,"
    replacement = "  manualReviewedAt: null,\\n  appealPendingAt: null,\\n  processingToken: null,"
    if source.count(anchor) != 1:
        raise SystemExit(f"asset fixture mismatch: {name}")
    path.write_text(source.replace(anchor, replacement))
'''
new = '''# Typed asset fixtures.
import re

fixture_files = [
    "src/services/social-media-moderation/social-media-moderation-worker.test-support.ts",
    "src/services/social-media-upload/social-media-upload-service.test.ts",
    "src/services/social-media/social-media-service.test.ts",
]
fixture_pattern = re.compile(
    r"(?m)^(?P<indent>\\s*)manualReviewedAt: null,\\n"
    r"(?P=indent)processingToken: null,$"
)
for name in fixture_files:
    fixture_path = Path(name)
    fixture_source = fixture_path.read_text()
    if "appealPendingAt: null," in fixture_source:
        continue

    def add_appeal_pending(match: re.Match[str]) -> str:
        indent = match.group("indent")
        return (
            f"{indent}manualReviewedAt: null,\\n"
            f"{indent}appealPendingAt: null,\\n"
            f"{indent}processingToken: null,"
        )

    fixture_source, count = fixture_pattern.subn(
        add_appeal_pending,
        fixture_source,
        count=1,
    )
    if count != 1:
        raise SystemExit(f"asset fixture mismatch: {name}")
    fixture_path.write_text(fixture_source)
'''
if source.count(old) != 1:
    raise SystemExit("fixture integration block mismatch")
path.write_text(source.replace(old, new))

appeal_test_path = Path("tests/social-media-appeals.test.ts")
appeal_test = appeal_test_path.read_text()
old_setup = """    const manual = options?.manual ?? false;
    await fixture.pool.query(
"""
new_setup = """    const manual = options?.manual ?? false;
    const assetTimestamp =
      retainedUntil.getTime() < now.getTime()
        ? new Date(retainedUntil.getTime() - DAY_MS)
        : now;
    await fixture.pool.query(
"""
if appeal_test.count(old_setup) != 1:
    raise SystemExit("appeal fixture timestamp setup mismatch")
appeal_test = appeal_test.replace(old_setup, new_setup)
old_values = """        retainedUntil,
        now,
        manual ? now : null,
"""
new_values = """        retainedUntil,
        assetTimestamp,
        manual ? now : null,
"""
if appeal_test.count(old_values) != 1:
    raise SystemExit("appeal fixture timestamp values mismatch")
appeal_test_path.write_text(appeal_test.replace(old_values, new_values))
