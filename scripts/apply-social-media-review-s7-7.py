import json
from pathlib import Path


def replace_once(path: str, old: str, new: str) -> None:
    file = Path(path)
    source = file.read_text()
    if source.count(old) != 1:
        raise SystemExit(f"replacement mismatch in {path}: {old[:80]!r}")
    file.write_text(source.replace(old, new))


# State machine and focused state-machine coverage.
replace_once(
    "src/modules/social-media/state-machine.ts",
    "  review_required: ['approved', 'rejected', 'deleted'],",
    "  review_required: ['quarantined', 'approved', 'rejected', 'deleted'],",
)
replace_once(
    "src/modules/social-media/state-machine.test.ts",
    "    ['review_required', 'approved', null, false, true],",
    "    ['review_required', 'quarantined', null, false, false],\n    ['review_required', 'approved', null, false, true],",
)

# Asset persistence and exact effective-allow constraints.
replace_once(
    "src/schema/social-media-assets.ts",
    "    mediaModerationLatencyMs: integer('media_moderation_latency_ms'),\n    processingToken: uuid('processing_token'),",
    "    mediaModerationLatencyMs: integer('media_moderation_latency_ms'),\n    manualReviewDecision: varchar('manual_review_decision', {\n      length: 32,\n    }).$type<'allow' | 'reject' | null>(),\n    manualReviewedAt: timestamp('manual_reviewed_at', {\n      withTimezone: true,\n      mode: 'date',\n    }),\n    processingToken: uuid('processing_token'),",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "    index('social_media_assets_processing_lease_idx').on(\n      table.state,\n      table.processingLeaseExpiresAt,\n      table.id,\n    ),",
    "    index('social_media_assets_processing_lease_idx').on(\n      table.state,\n      table.processingLeaseExpiresAt,\n      table.id,\n    ),\n    index('social_media_assets_manual_review_queue_idx').on(\n      table.state,\n      table.manualReviewDecision,\n      table.reviewRequiredAt,\n      table.id,\n    ),",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "      sql`${table.mediaModerationDecision} is null or ${table.state} = 'deleted' or (${table.mediaModerationDecision} = 'allow' and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.mediaModerationDecision} = 'review_required' and ${table.state} = 'review_required') or (${table.mediaModerationDecision} = 'reject' and ${table.state} = 'rejected')`,",
    "      sql`${table.mediaModerationDecision} is null or ${table.state} = 'deleted' or (${table.mediaModerationDecision} = 'allow' and ${table.manualReviewDecision} is null and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.mediaModerationDecision} = 'review_required' and ((${table.manualReviewDecision} is null and ${table.state} = 'review_required') or (${table.manualReviewDecision} = 'allow' and ${table.state} in ('quarantined', 'processing', 'approved')) or (${table.manualReviewDecision} = 'reject' and ${table.state} = 'rejected'))) or (${table.mediaModerationDecision} = 'reject' and ${table.manualReviewDecision} is null and ${table.state} = 'rejected')`,",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "    check(\n      'social_media_assets_media_moderation_failure_check',",
    "    check(\n      'social_media_assets_manual_review_check',\n      sql`(${table.manualReviewDecision} is null and ${table.manualReviewedAt} is null) or (${table.manualReviewDecision} in ('allow', 'reject') and ${table.manualReviewedAt} is not null and ${table.mediaModerationDecision} = 'review_required' and ${table.reviewRequiredAt} is not null and ${table.manualReviewedAt} >= ${table.reviewRequiredAt})`,\n    ),\n    check(\n      'social_media_assets_media_moderation_failure_check',",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "        and ${table.mediaModerationDecision} = 'allow'\n        and ${table.deliveryVersion} = 1",
    "        and (${table.mediaModerationDecision} = 'allow' or ${table.manualReviewDecision} = 'allow')\n        and ${table.deliveryVersion} = 1",
)
replace_once(
    "src/schema/social-media-assets.ts",
    "        and ${table.mediaModerationDecision} = 'allow'\n        and (\n          ${table.deliveryGeneratedAt} is null",
    "        and (${table.mediaModerationDecision} = 'allow' or ${table.manualReviewDecision} = 'allow')\n        and (\n          ${table.deliveryGeneratedAt} is null",
)

# Delivery worker accepts explicit manual allow without changing automated evidence.
delivery_path = Path("src/repositories/social-media-delivery-repository.ts")
delivery = delivery_path.read_text()
if "import { and, asc, eq, isNull, lte } from 'drizzle-orm';" not in delivery:
    raise SystemExit("delivery import mismatch")
delivery = delivery.replace(
    "import { and, asc, eq, isNull, lte } from 'drizzle-orm';",
    "import { and, asc, eq, isNull, lte, or } from 'drizzle-orm';",
)
old_allow = "eq(socialMediaAssets.mediaModerationDecision, 'allow')"
if delivery.count(old_allow) != 6:
    raise SystemExit(f"delivery allow count mismatch: {delivery.count(old_allow)}")
delivery = delivery.replace(
    old_allow,
    "or(\n              eq(socialMediaAssets.mediaModerationDecision, 'allow'),\n              eq(socialMediaAssets.manualReviewDecision, 'allow'),\n            )",
)
delivery_path.write_text(delivery)

# Repository layer and exports.
replace_once(
    "src/repositories/repository-layer.ts",
    "import { SocialMediaAssetRepository } from './social-media-asset-repository.js';",
    "import { SocialMediaAssetRepository } from './social-media-asset-repository.js';\nimport { SocialMediaReviewRepository } from './social-media-review-repository.js';",
)
replace_once(
    "src/repositories/repository-layer.ts",
    "  readonly socialMediaAssets: SocialMediaAssetRepository;\n  readonly socialModeration: SocialModerationRepository;",
    "  readonly socialMediaAssets: SocialMediaAssetRepository;\n  readonly socialMediaReviews: SocialMediaReviewRepository;\n  readonly socialModeration: SocialModerationRepository;",
)
replace_once(
    "src/repositories/repository-layer.ts",
    "    this.socialMediaAssets = new SocialMediaAssetRepository(db);\n    this.socialModeration = new SocialModerationRepository(db);",
    "    this.socialMediaAssets = new SocialMediaAssetRepository(db);\n    this.socialMediaReviews = new SocialMediaReviewRepository(db);\n    this.socialModeration = new SocialModerationRepository(db);",
)
replace_once(
    "src/repositories/index.ts",
    "export { SocialMediaModerationRepository } from './social-media-moderation-repository.js';",
    "export { SocialMediaModerationRepository } from './social-media-moderation-repository.js';\nexport { SocialMediaReviewRepository } from './social-media-review-repository.js';\nexport type { CreateSocialMediaReviewActionInput } from './social-media-review-repository.js';",
)

# Schema registration.
replace_once(
    "src/schema/index.ts",
    "export * from './social-media-assets.js';",
    "export * from './social-media-assets.js';\nexport * from './social-media-review-actions.js';",
)
replace_once(
    "src/schema/index.ts",
    "import { socialMediaAssets } from './social-media-assets.js';",
    "import { socialMediaAssets } from './social-media-assets.js';\nimport { socialMediaReviewActions } from './social-media-review-actions.js';",
)
replace_once(
    "src/schema/index.ts",
    "  socialMediaAssets,\n  workoutTemplates,",
    "  socialMediaAssets,\n  socialMediaReviewActions,\n  workoutTemplates,",
)

# Package CLI entry.
package_path = Path("package.json")
package = json.loads(package_path.read_text())
package["scripts"]["social:media-review"] = "node dist/scripts/social-media-review.js"
package_path.write_text(json.dumps(package, indent=2) + "\n")

# Migration journal.
journal_path = Path("src/db/migrations/meta/_journal.json")
journal = json.loads(journal_path.read_text())
if not any(entry["tag"] == "0030_social_media_review_operations" for entry in journal["entries"]):
    journal["entries"].append(
        {
            "idx": 30,
            "version": "7",
            "when": 1785650400000,
            "tag": "0030_social_media_review_operations",
            "breakpoints": True,
        }
    )
journal_path.write_text(json.dumps(journal, indent=2) + "\n")
