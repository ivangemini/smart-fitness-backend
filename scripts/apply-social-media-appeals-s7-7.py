import json
from pathlib import Path


def replace_once(path: str, old: str, new: str) -> None:
    file = Path(path)
    source = file.read_text()
    if source.count(old) != 1:
        raise SystemExit(f"replacement mismatch in {path}: {old[:90]!r}")
    file.write_text(source.replace(old, new))


# Asset schema and constraints.
replace_once(
    "src/schema/social-media-assets.ts",
    "    manualReviewedAt: timestamp('manual_reviewed_at', {\n      withTimezone: true,\n      mode: 'date',\n    }),\n    processingToken: uuid('processing_token'),",
    "    manualReviewedAt: timestamp('manual_reviewed_at', {\n      withTimezone: true,\n      mode: 'date',\n    }),\n    appealPendingAt: timestamp('appeal_pending_at', {\n      withTimezone: true,\n      mode: 'date',\n    }),\n    processingToken: uuid('processing_token'),",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "      sql`${table.mediaModerationDecision} is null or ${table.state} = 'deleted' or (${table.mediaModerationDecision} = 'allow' and ${table.manualReviewDecision} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.mediaModerationDecision} = 'review_required' and ((${table.manualReviewDecision} is null and ${table.state} = 'review_required') or (${table.manualReviewDecision} = 'allow' and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.manualReviewDecision} = 'reject' and ${table.state} = 'rejected'))) or (${table.mediaModerationDecision} = 'reject' and ${table.manualReviewDecision} is null and ${table.state} = 'rejected')`,",
    "      sql`${table.mediaModerationDecision} is null or ${table.state} = 'deleted' or (${table.mediaModerationDecision} = 'allow' and ${table.manualReviewDecision} is null and ${table.appealPendingAt} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.mediaModerationDecision} = 'review_required' and ((${table.manualReviewDecision} is null and ${table.state} = 'review_required') or (${table.manualReviewDecision} = 'allow' and ${table.appealPendingAt} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.manualReviewDecision} = 'reject' and ${table.appealPendingAt} is null and ${table.state} = 'rejected'))) or (${table.mediaModerationDecision} = 'reject' and ((${table.manualReviewDecision} is null and ${table.appealPendingAt} is null and ${table.state} = 'rejected') or (${table.manualReviewDecision} is null and ${table.appealPendingAt} is not null and ${table.state} = 'review_required') or (${table.manualReviewDecision} = 'allow' and ${table.appealPendingAt} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.manualReviewDecision} = 'reject' and ${table.appealPendingAt} is null and ${table.state} = 'rejected')))`,",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "      sql`(${table.manualReviewDecision} is null and ${table.manualReviewedAt} is null) or (${table.manualReviewDecision} in ('allow', 'reject') and ${table.manualReviewedAt} is not null and ${table.mediaModerationDecision} = 'review_required' and ${table.reviewRequiredAt} is not null and ${table.manualReviewedAt} >= ${table.reviewRequiredAt})`,",
    "      sql`(${table.manualReviewDecision} is null and ${table.manualReviewedAt} is null) or (${table.manualReviewDecision} in ('allow', 'reject') and ${table.manualReviewedAt} is not null and ${table.reviewRequiredAt} is not null and ${table.manualReviewedAt} >= ${table.reviewRequiredAt})`,",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "    check(\n      'social_media_assets_media_moderation_failure_check',",
    "    check(\n      'social_media_assets_appeal_pending_check',\n      sql`${table.appealPendingAt} is null or (${table.state} = 'review_required' and ${table.manualReviewDecision} is null and ${table.manualReviewedAt} is null and ${table.publicDescriptor} is null and ${table.normalizedMasterObjectKey} is not null and ${table.originCleanupAt} is null and ${table.retentionUntil} is null and ${table.reviewRequiredAt} is not null and ${table.appealPendingAt} = ${table.reviewRequiredAt})`,\n    ),\n    check(\n      'social_media_assets_media_moderation_failure_check',",
)

# Schema registry.
replace_once(
    "src/schema/index.ts",
    "export * from './social-media-assets.js';",
    "export * from './social-media-appeals.js';\nexport * from './social-media-assets.js';",
)
replace_once(
    "src/schema/index.ts",
    "import { socialMediaAssets } from './social-media-assets.js';",
    "import { socialMediaAppeals } from './social-media-appeals.js';\nimport { socialMediaAssets } from './social-media-assets.js';",
)
replace_once(
    "src/schema/index.ts",
    "  socialMediaAssets,\n  socialMediaReviewActions,",
    "  socialMediaAppeals,\n  socialMediaAssets,\n  socialMediaReviewActions,",
)

# Repository layer.
replace_once(
    "src/repositories/repository-layer.ts",
    "import { SocialMediaAssetRepository } from './social-media-asset-repository.js';",
    "import { SocialMediaAppealRepository } from './social-media-appeal-repository.js';\nimport { SocialMediaAssetRepository } from './social-media-asset-repository.js';",
)
replace_once(
    "src/repositories/repository-layer.ts",
    "  readonly socialMediaAssets: SocialMediaAssetRepository;\n  readonly socialMediaReviews: SocialMediaReviewRepository;",
    "  readonly socialMediaAppeals: SocialMediaAppealRepository;\n  readonly socialMediaAssets: SocialMediaAssetRepository;\n  readonly socialMediaReviews: SocialMediaReviewRepository;",
)
replace_once(
    "src/repositories/repository-layer.ts",
    "    this.socialMediaAssets = new SocialMediaAssetRepository(db);\n    this.socialMediaReviews = new SocialMediaReviewRepository(db);",
    "    this.socialMediaAppeals = new SocialMediaAppealRepository(db);\n    this.socialMediaAssets = new SocialMediaAssetRepository(db);\n    this.socialMediaReviews = new SocialMediaReviewRepository(db);",
)
replace_once(
    "src/repositories/index.ts",
    "export { SocialMediaAssetRepository } from './social-media-asset-repository.js';",
    "export { SocialMediaAppealRepository } from './social-media-appeal-repository.js';\nexport type { CreateSocialMediaAppealRowInput } from './social-media-appeal-repository.js';\nexport { SocialMediaAssetRepository } from './social-media-asset-repository.js';",
)

# Module exports.
replace_once(
    "src/modules/social-media/index.ts",
    "export * from './contracts.js';",
    "export * from './appeal-contracts.js';\nexport * from './contracts.js';",
)
replace_once(
    "src/modules/social-media/index.ts",
    "export * from './normalization-contracts.js';",
    "export * from './normalization-contracts.js';\nexport * from './retention.js';",
)

# Appeal rate limit.
replace_once(
    "src/services/social-write-rate-limit/social-write-rate-limit-service.ts",
    "  'media_upload_complete',\n] as const;",
    "  'media_upload_complete',\n  'media_appeal_create',\n] as const;",
)
replace_once(
    "src/services/social-write-rate-limit/social-write-rate-limit-service.ts",
    "  media_upload_complete: [\n    { policyKey: 'media_upload_complete_10m', limit: 10, windowSeconds: 600 },\n    { policyKey: 'media_upload_complete_day', limit: 40, windowSeconds: 86400 },\n  ],",
    "  media_upload_complete: [\n    { policyKey: 'media_upload_complete_10m', limit: 10, windowSeconds: 600 },\n    { policyKey: 'media_upload_complete_day', limit: 40, windowSeconds: 86400 },\n  ],\n  media_appeal_create: [\n    { policyKey: 'media_appeal_create_day', limit: 5, windowSeconds: 86400 },\n  ],",
)

# Rejected evidence retention after automated moderation.
replace_once(
    "src/repositories/social-media-moderation-repository.ts",
    "import type { NormalizedSocialMediaMaster } from '../modules/social-media/normalization-contracts.js';",
    "import type { NormalizedSocialMediaMaster } from '../modules/social-media/normalization-contracts.js';\nimport { getSocialMediaRejectedRetentionUntil } from '../modules/social-media/retention.js';",
)
replace_once(
    "src/repositories/social-media-moderation-repository.ts",
    "          ...(input.decision === 'reject' ? { rejectedAt: input.now } : {}),",
    "          ...(input.decision === 'reject'\n            ? {\n                rejectedAt: input.now,\n                retentionUntil: getSocialMediaRejectedRetentionUntil(input.now),\n              }\n            : {}),",
)

# Retention-aware cleanup.
cleanup_path = Path("src/repositories/social-media-cleanup-repository.ts")
cleanup = cleanup_path.read_text()
cleanup = cleanup.replace("  isNull,\n  ne,", "  isNull,\n  lte,\n  ne,")
old_eligibility = """const originCleanupEligibility = () =>
  or(
    inArray(socialMediaAssets.state, [...UNCONDITIONAL_ORIGIN_CLEANUP_STATES]),
    and(
      eq(socialMediaAssets.state, 'rejected'),
      isNull(socialMediaAssets.manualReviewDecision),
    ),
  );
"""
new_eligibility = """const originCleanupEligibility = (now: Date) =>
  or(
    inArray(socialMediaAssets.state, [...UNCONDITIONAL_ORIGIN_CLEANUP_STATES]),
    and(
      eq(socialMediaAssets.state, 'rejected'),
      isNull(socialMediaAssets.appealPendingAt),
      lte(socialMediaAssets.retentionUntil, now),
    ),
  );
"""
if cleanup.count(old_eligibility) != 1:
    raise SystemExit("cleanup eligibility mismatch")
cleanup = cleanup.replace(old_eligibility, new_eligibility)
if cleanup.count("originCleanupEligibility(),") != 2:
    raise SystemExit("cleanup eligibility call count mismatch")
cleanup = cleanup.replace("originCleanupEligibility(),", "originCleanupEligibility(now),")
old_signature = """  async listTerminalCleanupCandidates(
    limit: number,
  ): Promise<SocialMediaAssetRow[]> {
"""
new_signature = """  async listTerminalCleanupCandidates(
    now: Date,
    limit: number,
  ): Promise<SocialMediaAssetRow[]> {
"""
if cleanup.count(old_signature) != 1:
    raise SystemExit("cleanup list signature mismatch")
cleanup_path.write_text(cleanup.replace(old_signature, new_signature))
replace_once(
    "src/services/social-media-cleanup/social-media-cleanup-service.ts",
    "    const rows = await this.store.listTerminalCleanupCandidates(limit);",
    "    const rows = await this.store.listTerminalCleanupCandidates(\n      this.now(),\n      limit,\n    );",
)

# Migration journal.
journal_path = Path("src/db/migrations/meta/_journal.json")
journal = json.loads(journal_path.read_text())
if not any(entry["tag"] == "0031_social_media_owner_appeals" for entry in journal["entries"]):
    journal["entries"].append(
        {
            "idx": 31,
            "version": "7",
            "when": 1785653400000,
            "tag": "0031_social_media_owner_appeals",
            "breakpoints": True,
        }
    )
journal_path.write_text(json.dumps(journal, indent=2) + "\n")

# Canonical schema inventories.
replace_once(
    "tests/helpers/expected-public-tables.ts",
    "  'social_media_assets',\n  'social_media_review_actions',",
    "  'social_media_appeals',\n  'social_media_assets',\n  'social_media_review_actions',",
)
replace_once(
    "tests/schema.test.ts",
    "      'socialMediaAssets',\n      'socialMediaReviewActions',",
    "      'socialMediaAppeals',\n      'socialMediaAssets',\n      'socialMediaReviewActions',",
)
replace_once(
    "tests/social-media-assets-migration.test.ts",
    "      'manual_reviewed_at',\n    ]);",
    "      'manual_reviewed_at',\n      'appeal_pending_at',\n    ]);",
)

# Typed asset fixtures.
fixture_files = [
    "src/services/social-media-moderation/social-media-moderation-worker.test-support.ts",
    "src/services/social-media-upload/social-media-upload-service.test.ts",
    "src/services/social-media/social-media-service.test.ts",
]
for name in fixture_files:
    path = Path(name)
    source = path.read_text()
    anchor = "  manualReviewedAt: null,\n  processingToken: null,"
    replacement = "  manualReviewedAt: null,\n  appealPendingAt: null,\n  processingToken: null,"
    if source.count(anchor) != 1:
        raise SystemExit(f"asset fixture mismatch: {name}")
    path.write_text(source.replace(anchor, replacement))
