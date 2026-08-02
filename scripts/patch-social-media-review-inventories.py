from pathlib import Path


def replace_once(path: str, old: str, new: str) -> None:
    file = Path(path)
    source = file.read_text()
    if source.count(old) != 1:
        raise SystemExit(f"inventory target mismatch in {path}: {old!r}")
    file.write_text(source.replace(old, new))


replace_once(
    "tests/helpers/expected-public-tables.ts",
    "  'social_media_assets',\n  'social_moderation_actions',",
    "  'social_media_assets',\n  'social_media_review_actions',\n  'social_moderation_actions',",
)

replace_once(
    "tests/social-media-assets-migration.test.ts",
    "      'delivery_cleanup_at',\n    ]);",
    "      'delivery_cleanup_at',\n      'manual_review_decision',\n      'manual_reviewed_at',\n    ]);",
)
