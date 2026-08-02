from pathlib import Path

replacements = {
    "src/schema/social-media-assets.ts": (
        ("${table.manualReviewDecision} = 'allow'", "${table.manualReviewDecision} is not distinct from 'allow'", 2),
        ("${table.manualReviewDecision} = 'reject'", "${table.manualReviewDecision} is not distinct from 'reject'", 2),
    ),
    "src/db/migrations/0031_social_media_owner_appeals.sql": (
        ('"manual_review_decision" = \'allow\'', '"manual_review_decision" is not distinct from \'allow\'', 2),
        ('"manual_review_decision" = \'reject\'', '"manual_review_decision" is not distinct from \'reject\'', 2),
    ),
}

for file_name, file_replacements in replacements.items():
    path = Path(file_name)
    source = path.read_text()
    for old, new, expected_count in file_replacements:
        actual_count = source.count(old)
        if actual_count != expected_count:
            raise SystemExit(
                f"replacement mismatch in {file_name}: {old!r} expected {expected_count}, got {actual_count}"
            )
        source = source.replace(old, new)
    path.write_text(source)
