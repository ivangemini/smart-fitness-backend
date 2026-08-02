from pathlib import Path

path = Path("tests/social-media-review.test.ts")
source = path.read_text()

old_import = "import { SocialMediaDeliveryRepository } from '../src/repositories/social-media-delivery-repository.js';"
new_import = """import { SocialMediaCleanupRepository } from '../src/repositories/social-media-cleanup-repository.js';
import { SocialMediaDeliveryRepository } from '../src/repositories/social-media-delivery-repository.js';"""
if source.count(old_import) != 1:
    raise SystemExit("cleanup import target mismatch")
source = source.replace(old_import, new_import)

old_repository = """  const deliveryRepository = database
    ? new SocialMediaDeliveryRepository(database.db)
    : null;
"""
new_repository = """  const deliveryRepository = database
    ? new SocialMediaDeliveryRepository(database.db)
    : null;
  const cleanupRepository = database
    ? new SocialMediaCleanupRepository(database.db)
    : null;
"""
if source.count(old_repository) != 1:
    raise SystemExit("cleanup repository target mismatch")
source = source.replace(old_repository, new_repository)

old_assertion = """    expect(rows[0]?.retention_until).toBeInstanceOf(Date);
  });
"""
new_assertion = """    expect(rows[0]?.retention_until).toBeNull();
    const cleanupCandidates =
      await cleanupRepository!.listTerminalCleanupCandidates(10);
    expect(cleanupCandidates.map((candidate) => candidate.id)).not.toContain(
      asset.assetId,
    );
  });
"""
if source.count(old_assertion) != 1:
    raise SystemExit("retention assertion target mismatch")
path.write_text(source.replace(old_assertion, new_assertion))
