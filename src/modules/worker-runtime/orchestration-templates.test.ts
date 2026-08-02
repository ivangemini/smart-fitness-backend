import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(path, 'utf8');

const servicePaths = [
  'deploy/systemd/smart-fitness-media-cleanup.service.example',
  'deploy/systemd/smart-fitness-media-delivery.service.example',
  'deploy/systemd/smart-fitness-media-delivery-recovery.service.example',
  'deploy/systemd/smart-fitness-media-moderation.service.example',
  'deploy/systemd/smart-fitness-media-moderation-recovery.service.example',
  'deploy/systemd/smart-fitness-media-upload-expiry.service.example',
] as const;

const timerPaths = [
  'deploy/systemd/smart-fitness-media-cleanup.timer.example',
  'deploy/systemd/smart-fitness-media-delivery-recovery.timer.example',
  'deploy/systemd/smart-fitness-media-moderation-recovery.timer.example',
  'deploy/systemd/smart-fitness-media-upload-expiry.timer.example',
] as const;

describe('social media worker process templates', () => {
  it('keeps every systemd service gated and free of inline secrets', () => {
    for (const path of servicePaths) {
      const content = read(path);
      expect(content).toContain(
        'ConditionPathExists=/etc/smart-fitness/workers.enabled',
      );
      expect(content).toContain(
        'EnvironmentFile=/etc/smart-fitness/backend.env',
      );
      expect(content).toContain('NoNewPrivileges=true');
      expect(content).not.toMatch(
        /(?:API_KEY|SECRET|PASSWORD|ACCESS_KEY_ID)=/u,
      );
      expect(content).not.toMatch(/--(?:asset|user|object|token|state)-/u);
    }
  });

  it('uses bounded process-manager backoff only for continuous workers', () => {
    for (const path of [
      'deploy/systemd/smart-fitness-media-delivery.service.example',
      'deploy/systemd/smart-fitness-media-moderation.service.example',
    ]) {
      const content = read(path);
      expect(content).toContain('--mode continuous');
      expect(content).toContain('Restart=on-failure');
      expect(content).toContain('RestartSec=30s');
      expect(content).toContain('StartLimitBurst=5');
    }

    for (const path of servicePaths.filter(
      (entry) =>
        !entry.endsWith('media-delivery.service.example') &&
        !entry.endsWith('media-moderation.service.example'),
    )) {
      const content = read(path);
      expect(content).toContain('Type=oneshot');
      expect(content).not.toContain('Restart=always');
    }
  });

  it('keeps timers explicit, persistent, and jittered', () => {
    for (const path of timerPaths) {
      const content = read(path);
      expect(content).toContain('Persistent=true');
      expect(content).toContain('RandomizedDelaySec=');
      expect(content).toContain('WantedBy=timers.target');
    }
  });

  it('keeps the Docker Compose template manual and non-restarting', () => {
    const content = read('deploy/docker-compose.workers.yml.example');

    expect(content).toContain('- workers-manual');
    expect(content).toContain('restart: "no"');
    expect(content).toContain('social:media-worker-readiness');
    expect(content).toContain('social:media-cleanup-worker');
    expect(content).toContain('social:media-delivery-worker');
    expect(content).toContain('social:media-moderation-worker');
    expect(content).toContain('social:media-upload-expiry-worker');
    expect(content).not.toMatch(/ports:/u);
    expect(content).not.toMatch(
      /(?:API_KEY|SECRET|PASSWORD|ACCESS_KEY_ID)=/u,
    );
  });
});
