import { readFileSync, writeFileSync } from 'node:fs';

const replaceOnce = (source, expected, replacement, label) => {
  if (!source.includes(expected)) {
    throw new Error(`Unable to apply ${label}: expected source was not found`);
  }
  return source.replace(expected, replacement);
};

const servicePath = 'src/services/social-media/social-media-service.ts';
let service = readFileSync(servicePath, 'utf8');
service = replaceOnce(
  service,
  '  SOCIAL_MEDIA_LIFECYCLE_VERSION,\n  socialMediaAssetInternalDtoSchema,',
  '  SOCIAL_MEDIA_LIFECYCLE_VERSION,\n  SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION,\n  socialMediaAssetInternalDtoSchema,',
  'descriptor version import',
);
service = replaceOnce(
  service,
  `    const publicDescriptor = input.publicDescriptor
      ? socialMediaPublicDescriptorSchema.parse(input.publicDescriptor)
      : null;
    if (
      publicDescriptor &&
      (publicDescriptor.assetId !== assetId ||
        publicDescriptor.schemaVersion !== SOCIAL_MEDIA_LIFECYCLE_VERSION)
    ) {`,
  `    const publicDescriptor = input.publicDescriptor
      ? socialMediaPublicDescriptorSchema.parse(input.publicDescriptor)
      : null;
    const row = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    if (
      publicDescriptor &&
      (publicDescriptor.assetId !== assetId ||
        publicDescriptor.assetType !== row.assetType ||
        publicDescriptor.schemaVersion !==
          SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION)
    ) {`,
  'descriptor ownership validation',
);
writeFileSync(servicePath, service);

const testPath = 'src/services/social-media/social-media-service.test.ts';
let test = readFileSync(testPath, 'utf8');
const insertionMarker =
  "  it('uses state version and processing token to reject stale worker results', async () => {";
const newTest = `  it('rejects an approved descriptor for another media asset type', async () => {
    const service = new SocialMediaService(new InMemoryMediaAssetStore());
    const userId = randomUUID();
    const created = await createAsset(
      service,
      userId,
      'workout_post_image',
      'media-request-00000002',
    );
    const quarantined = await service.markQuarantined(
      userId,
      created.assetId,
      created.stateVersion,
    );
    const started = await service.beginProcessing(
      userId,
      created.assetId,
      quarantined.stateVersion,
    );

    await expect(
      service.completeProcessing(userId, created.assetId, {
        expectedStateVersion: started.asset.stateVersion,
        processingToken: started.processingToken,
        nextState: 'approved',
        reasonCode: null,
        publicDescriptor: createDescriptor(created.assetId, 'avatar'),
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_INVALID_TRANSITION' });
  });

`;
test = replaceOnce(
  test,
  insertionMarker,
  `${newTest}${insertionMarker}`,
  'descriptor ownership test',
);
writeFileSync(testPath, test);
