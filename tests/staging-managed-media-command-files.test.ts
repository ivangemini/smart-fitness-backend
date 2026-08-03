import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { stagingManagedMediaCommandFilePort } from '../src/operations/staging-managed-media-command.js';

const createdDirectories: string[] = [];

const createDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'smart-fitness-staging-'));
  createdDirectories.push(directory);
  return directory;
};

afterEach(async () => {
  await Promise.all(
    createdDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('staging managed-media command file port', () => {
  it('reads exact bounded bytes without retaining a path in the result', async () => {
    const directory = await createDirectory();
    const path = join(directory, 'fixture.png');
    const bytes = new Uint8Array([1, 2, 3, 4]);
    await writeFile(path, bytes);

    await expect(
      stagingManagedMediaCommandFilePort.readBytes(path, 4),
    ).resolves.toEqual(bytes);
    await expect(
      stagingManagedMediaCommandFilePort.readBytes(path, 3),
    ).rejects.toThrow('invalid');
  });

  it('rejects invalid UTF-8 in bounded JSON inputs', async () => {
    const directory = await createDirectory();
    const path = join(directory, 'invalid.json');
    await writeFile(path, new Uint8Array([0xff, 0xfe, 0xfd]));

    await expect(
      stagingManagedMediaCommandFilePort.readText(path, 16),
    ).rejects.toThrow();
  });

  it('uses create-only evidence semantics', async () => {
    const directory = await createDirectory();
    const path = join(directory, 'evidence.json');

    await expect(
      stagingManagedMediaCommandFilePort.writeCreateOnly(path, '{}\n'),
    ).resolves.toBeUndefined();
    await expect(
      stagingManagedMediaCommandFilePort.writeCreateOnly(
        path,
        '{"new":true}\n',
      ),
    ).rejects.toMatchObject({ code: 'EEXIST' });
  });
});
