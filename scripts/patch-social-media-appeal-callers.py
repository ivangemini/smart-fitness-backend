from pathlib import Path

path = Path("tests/social-media-review.test.ts")
source = path.read_text()
old_type = """      retention_until: Date;
      public_descriptor: unknown;
"""
new_type = """      retention_until: Date | null;
      public_descriptor: unknown;
"""
if source.count(old_type) != 1:
    raise SystemExit("review retention type mismatch")
source = source.replace(old_type, new_type)

old_assertion = """    expect(rows[0]?.retention_until).toBeNull();
    const cleanupCandidates =
      await cleanupRepository!.listTerminalCleanupCandidates(10);
    expect(cleanupCandidates.map((candidate) => candidate.id)).not.toContain(
      asset.assetId,
    );
"""
new_assertion = """    expect(rows[0]?.retention_until).toBeInstanceOf(Date);
    const retentionUntil = rows[0]?.retention_until;
    expect(retentionUntil).not.toBeNull();
    const beforeExpiry = await cleanupRepository!.listTerminalCleanupCandidates(
      new Date(retentionUntil!.getTime() - 1),
      10,
    );
    expect(beforeExpiry.map((candidate) => candidate.id)).not.toContain(
      asset.assetId,
    );
    const afterExpiry = await cleanupRepository!.listTerminalCleanupCandidates(
      new Date(retentionUntil!.getTime() + 1),
      10,
    );
    expect(afterExpiry.map((candidate) => candidate.id)).toContain(asset.assetId);
"""
if source.count(old_assertion) != 1:
    raise SystemExit("review retention assertion mismatch")
path.write_text(source.replace(old_assertion, new_assertion))

appeal_path = Path("tests/social-media-appeals.test.ts")
appeal = appeal_path.read_text()
old_options = """    options?: { manual?: boolean; retainedUntil?: Date },
  ): Promise<RejectedAsset> => {
    const assetId = randomUUID();
    const stateVersion = 5;
    const now = new Date('2026-08-02T08:00:00.000Z');
"""
new_options = """    options?: { manual?: boolean; retainedUntil?: Date; createdAt?: Date },
  ): Promise<RejectedAsset> => {
    const assetId = randomUUID();
    const stateVersion = 5;
    const now = options?.createdAt ?? new Date('2026-08-02T08:00:00.000Z');
"""
if appeal.count(old_options) != 1:
    raise SystemExit("appeal fixture options mismatch")
appeal = appeal.replace(old_options, new_options)

old_expired = """    const expired = await createRejectedAsset(owner.user.id, {
      retainedUntil: new Date('2026-08-01T08:00:00.000Z'),
    });
"""
new_expired = """    const expired = await createRejectedAsset(owner.user.id, {
      createdAt: new Date('2026-07-18T08:00:00.000Z'),
      retainedUntil: new Date('2026-08-01T08:00:00.000Z'),
    });
"""
if appeal.count(old_expired) != 1:
    raise SystemExit("expired appeal fixture mismatch")
appeal_path.write_text(appeal.replace(old_expired, new_expired))
