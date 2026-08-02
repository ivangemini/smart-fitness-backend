from pathlib import Path

path = Path("src/schema/social-media-assets.ts")
source = path.read_text()
block = """    index('social_media_assets_manual_review_queue_idx').on(
      table.state,
      table.manualReviewDecision,
      table.reviewRequiredAt,
      table.id,
    ),
"""
if source.count(block) != 1:
    raise SystemExit("manual review queue index block mismatch")
path.write_text(source.replace(block, ""))
