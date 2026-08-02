import re
from pathlib import Path

asset_schema_path = Path("src/schema/social-media-assets.ts")
asset_schema = asset_schema_path.read_text()
old_imports = """import type {
  ModerationDecision,
  ModerationReasonCode,
} from '../modules/content-moderation/contracts.js';
import type {
  MediaFitnessContext,
  MediaModerationCategorySignal,
  MediaModerationDecision,
  MediaModerationFailureCode,
  MediaModerationReasonCode,
  MediaRiskContext,
} from '../modules/media-moderation/contracts.js';
import type {
  SocialMediaAssetType,
  SocialMediaPublicDescriptor,
  SocialMediaState,
  SocialMediaStateReasonCode,
} from '../modules/social-media/contracts.js';
import type { SocialMediaUploadType } from '../modules/social-media/upload-contracts.js';
"""
new_imports = """import type * as Content from '../modules/content-moderation/contracts.js';
import type * as Media from '../modules/media-moderation/contracts.js';
import type * as Social from '../modules/social-media/contracts.js';
import type * as Upload from '../modules/social-media/upload-contracts.js';
"""
if asset_schema.count(old_imports) != 1:
    raise SystemExit("asset schema type import block mismatch")
asset_schema = asset_schema.replace(old_imports, new_imports)
type_qualifiers = {
    "ModerationDecision": "Content.ModerationDecision",
    "ModerationReasonCode": "Content.ModerationReasonCode",
    "MediaFitnessContext": "Media.MediaFitnessContext",
    "MediaModerationCategorySignal": "Media.MediaModerationCategorySignal",
    "MediaModerationDecision": "Media.MediaModerationDecision",
    "MediaModerationFailureCode": "Media.MediaModerationFailureCode",
    "MediaModerationReasonCode": "Media.MediaModerationReasonCode",
    "MediaRiskContext": "Media.MediaRiskContext",
    "SocialMediaAssetType": "Social.SocialMediaAssetType",
    "SocialMediaPublicDescriptor": "Social.SocialMediaPublicDescriptor",
    "SocialMediaState": "Social.SocialMediaState",
    "SocialMediaStateReasonCode": "Social.SocialMediaStateReasonCode",
    "SocialMediaUploadType": "Upload.SocialMediaUploadType",
}
for type_name, qualified_name in type_qualifiers.items():
    asset_schema = re.sub(
        rf"(?<![.\w]){type_name}\b",
        qualified_name,
        asset_schema,
    )
asset_schema_path.write_text(asset_schema)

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
