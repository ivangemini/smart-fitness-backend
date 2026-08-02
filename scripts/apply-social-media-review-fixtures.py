from pathlib import Path


FILES = [
    "src/services/social-media-moderation/social-media-moderation-worker.test-support.ts",
    "src/services/social-media-upload/social-media-upload-service.test.ts",
    "src/services/social-media/social-media-service.test.ts",
]

for name in FILES:
    path = Path(name)
    source = path.read_text()
    anchor = "  mediaModerationLatencyMs: null,\n  processingToken: null,"
    replacement = (
        "  mediaModerationLatencyMs: null,\n"
        "  manualReviewDecision: null,\n"
        "  manualReviewedAt: null,\n"
        "  processingToken: null,"
    )
    if source.count(anchor) != 1:
        raise SystemExit(f"fixture anchor mismatch: {name}")
    path.write_text(source.replace(anchor, replacement))
