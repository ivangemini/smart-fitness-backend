from pathlib import Path
import re

contracts_path = Path('src/modules/media-delivery/contracts.ts')
contracts = contracts_path.read_text()
old = '''export const buildManagedMediaAssetPrefix = (
  ownerId: string,
  assetId: string,
): string => {
  assertUuid(ownerId, 'Owner ID');
  assertUuid(assetId, 'Asset ID');
  return `${MANAGED_MEDIA_PUBLIC_KEY_PREFIX}${ownerId}/${assetId}/`;
};

export const buildManagedMediaVariantObjectKey = (input: {
  ownerId: string;
  assetId: string;
  variantName: string;
  contentHash: string;
}): string => {
'''
new = '''export const buildManagedMediaAssetPrefix = (assetId: string): string => {
  assertUuid(assetId, 'Asset ID');
  return `${MANAGED_MEDIA_PUBLIC_KEY_PREFIX}${assetId}/`;
};

export const buildManagedMediaVariantObjectKey = (input: {
  assetId: string;
  variantName: string;
  contentHash: string;
}): string => {
'''
if contracts.count(old) != 1:
    raise SystemExit(f'media delivery contract target count: {contracts.count(old)}')
contracts = contracts.replace(old, new)
old_return = '''  return `${buildManagedMediaAssetPrefix(input.ownerId, input.assetId)}${input.variantName}/${input.contentHash}.jpg`;
'''
new_return = '''  return `${buildManagedMediaAssetPrefix(input.assetId)}${input.variantName}/${input.contentHash}.jpg`;
'''
if contracts.count(old_return) != 1:
    raise SystemExit(f'variant key return target count: {contracts.count(old_return)}')
contracts_path.write_text(contracts.replace(old_return, new_return))

descriptor_path = Path('src/modules/social-media/contracts.ts')
descriptor = descriptor_path.read_text()
old_descriptor = '''      const expectedSuffix = `/${descriptor.assetId}/${name}/${variant.contentHash}.jpg`;
      if (
        url.protocol !== 'https:' ||
        !url.pathname.includes('/public/social-media/v1/') ||
        !url.pathname.endsWith(expectedSuffix)
      ) {
'''
new_descriptor = '''      const expectedPath = `/public/social-media/v1/${descriptor.assetId}/${name}/${variant.contentHash}.jpg`;
      if (url.protocol !== 'https:' || url.pathname !== expectedPath) {
'''
if descriptor.count(old_descriptor) != 1:
    raise SystemExit(f'descriptor URL target count: {descriptor.count(old_descriptor)}')
descriptor_path.write_text(descriptor.replace(old_descriptor, new_descriptor))

simple_replacements = {
    'src/services/social-media-delivery/social-media-delivery-worker.ts': [
        ('          ownerId: row.userId,\n', ''),
        ('buildManagedMediaAssetPrefix(row.userId, row.id)', 'buildManagedMediaAssetPrefix(row.id)'),
    ],
    'src/services/social-media-cleanup/social-media-cleanup-service.ts': [
        ('buildManagedMediaAssetPrefix(row.userId, row.id)', 'buildManagedMediaAssetPrefix(row.id)'),
    ],
    'src/modules/media-delivery/memory-provider.test.ts': [
        ('    const ownerId = randomUUID();\n', ''),
        ('      ownerId: randomUUID(),\n', ''),
        ('buildManagedMediaAssetPrefix(ownerId, assetId)', 'buildManagedMediaAssetPrefix(assetId)'),
    ],
}
for filename, replacements in simple_replacements.items():
    path = Path(filename)
    text = path.read_text()
    for old_value, new_value in replacements:
        count = text.count(old_value)
        if count != 1:
            raise SystemExit(f'{filename}: expected one {old_value!r}, found {count}')
        text = text.replace(old_value, new_value)
    path.write_text(text)

memory_test_path = Path('src/modules/media-delivery/memory-provider.test.ts')
memory_test = memory_test_path.read_text()
owner_argument = '      ownerId,\n'
owner_argument_count = memory_test.count(owner_argument)
if owner_argument_count != 2:
    raise SystemExit(
        f'{memory_test_path}: expected two {owner_argument!r}, found {owner_argument_count}'
    )
memory_test_path.write_text(memory_test.replace(owner_argument, ''))

url_files = [
    'src/modules/social-media/state-machine.test.ts',
    'src/modules/social-media/contracts.test.ts',
    'src/services/social-media/social-media-service.test.ts',
    'tests/social-media-approved-delivery-migration.test.ts',
    'tests/social-managed-avatar-profile.test.ts',
    'tests/social-report-evidence.test.ts',
]
url_patterns = [
    (r'/public/social-media/v1/\$\{ownerId\}/\$\{assetId\}/', '/public/social-media/v1/${assetId}/'),
    (r'/public/social-media/v1/\$\{session\.user\.id\}/\$\{assetId\}/', '/public/social-media/v1/${assetId}/'),
    (r'/public/social-media/v1/\$\{randomUUID\(\)\}/\$\{assetId\}/', '/public/social-media/v1/${assetId}/'),
]
for filename in url_files:
    path = Path(filename)
    text = path.read_text()
    for pattern, replacement in url_patterns:
        text = re.sub(pattern, replacement, text)
    path.write_text(text)

contracts_test_path = Path('src/modules/social-media/contracts.test.ts')
contracts_test = contracts_test_path.read_text()
contracts_test = contracts_test.replace('  const ownerId = randomUUID();\n', '')
old_invalid = "      `https://media.test.invalid/public/social-media/v1/${randomUUID()}/${randomUUID()}/avatar_64/${'a'.repeat(64)}.jpg`,"
new_invalid = "      `https://media.test.invalid/public/social-media/v1/${randomUUID()}/avatar_64/${'a'.repeat(64)}.jpg`,"
if contracts_test.count(old_invalid) != 1:
    raise SystemExit(f'cross-asset fixture target count: {contracts_test.count(old_invalid)}')
contracts_test_path.write_text(contracts_test.replace(old_invalid, new_invalid))

delivery_test_path = Path('tests/social-media-delivery-worker.test.ts')
delivery_test = delivery_test_path.read_text()
delivery_test, count = re.subn(
    r'(buildManagedMediaVariantObjectKey\(\{\n)\s*ownerId: [^\n]+,\n',
    r'\1',
    delivery_test,
)
if count != 1:
    raise SystemExit(f'delivery worker object-key owner target count: {count}')
delivery_test_path.write_text(delivery_test)

all_text = '\n'.join(
    path.read_text()
    for root in (Path('src'), Path('tests'))
    for path in root.rglob('*.ts')
)
for pattern in [
    r'buildManagedMediaAssetPrefix\([^)\n]*,',
    r'buildManagedMediaVariantObjectKey\(\{\s*ownerId:',
    r'/public/social-media/v1/\$\{ownerId\}/',
    r'/public/social-media/v1/\$\{session\.user\.id\}/',
]:
    if re.search(pattern, all_text):
        raise SystemExit(f'owner-coupled public key remains: {pattern}')
