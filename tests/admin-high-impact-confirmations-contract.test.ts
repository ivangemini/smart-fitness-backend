import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const administrationRoot = resolve(
  repositoryRoot,
  'admin-console',
  'app',
  '(console)',
  'administration',
);

const readAdministrationPage = (segment: string) =>
  readFile(resolve(administrationRoot, segment, 'page.tsx'), 'utf8');

const expectConfirmationBefore = (
  source: string,
  functionMarker: string,
  mutationMarker: string,
) => {
  const functionStart = source.indexOf(functionMarker);
  const confirmation = source.indexOf('window.confirm(', functionStart);
  const mutation = source.indexOf(mutationMarker, functionStart);

  expect(functionStart).toBeGreaterThanOrEqual(0);
  expect(confirmation).toBeGreaterThan(functionStart);
  expect(mutation).toBeGreaterThan(confirmation);
};

describe('admin high-impact confirmation contract', () => {
  it('guards moderation decisions and content visibility changes', async () => {
    const source = await readAdministrationPage('moderation');

    expectConfirmationBefore(
      source,
      'const transition = async',
      '/transition`',
    );
    expectConfirmationBefore(
      source,
      'const restriction = async',
      '/restriction`',
    );
    expect(source).toContain('Контент станет недоступен пользователям.');
  });

  it('guards delivery invalidation and sync conflict resolution', async () => {
    const source = await readAdministrationPage('delivery-sync');

    expectConfirmationBefore(
      source,
      'const deliveryAction = async',
      '/${action}`',
    );
    expectConfirmationBefore(
      source,
      'const resolveConflict = async',
      '/resolve`',
    );
    expect(source).toContain('Устройство перестанет получать push');
    expect(source).toContain('Удалённое состояние будет отброшено');
  });

  it('guards privacy cleanup actions that can remove access or resume deletion', async () => {
    const source = await readAdministrationPage('privacy');

    expectConfirmationBefore(
      source,
      'const artifactAction = async',
      '/${action}`',
    );
    expectConfirmationBefore(
      source,
      'const retryDeletion = async',
      '/retry-cleanup`',
    );
    expect(source).toContain('Пользователь потеряет доступ к этому артефакту.');
    expect(source).toContain('штатный процесс удаления сможет продолжиться');
  });

  it('guards canonical publication and evidence trust changes', async () => {
    const source = await readAdministrationPage('knowledge');

    expectConfirmationBefore(
      source,
      'const publishVersion = async',
      '/publish`',
    );
    expectConfirmationBefore(
      source,
      'const setAllowlisted = async',
      '/allowlist`',
    );
    expect(source).toContain(
      'станет доступен пользователям как действующая версия знаний',
    );
    expect(source).toContain(
      'сможет удовлетворять требованиям публикации материалов',
    );
  });
});
