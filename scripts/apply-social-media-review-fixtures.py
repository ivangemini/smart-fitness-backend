from pathlib import Path
import re


FILES = [
    "src/services/social-media-moderation/social-media-moderation-worker.test-support.ts",
    "src/services/social-media-upload/social-media-upload-service.test.ts",
    "src/services/social-media/social-media-service.test.ts",
]

pattern = re.compile(
    r"(?m)^(?P<indent>\s*)mediaModerationLatencyMs: null,\n"
    r"(?P=indent)processingToken: null,$"
)

for name in FILES:
    path = Path(name)
    source = path.read_text()

    def replacement(match: re.Match[str]) -> str:
        indent = match.group("indent")
        return (
            f"{indent}mediaModerationLatencyMs: null,\n"
            f"{indent}manualReviewDecision: null,\n"
            f"{indent}manualReviewedAt: null,\n"
            f"{indent}processingToken: null,"
        )

    source, count = pattern.subn(replacement, source, count=1)
    if count != 1:
        raise SystemExit(f"fixture anchor mismatch: {name}")
    path.write_text(source)
