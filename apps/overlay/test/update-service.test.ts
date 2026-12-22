import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeProgressPct,
  formatDownloadProgressLabel,
  PERIODIC_UPDATE_CHECK_INTERVAL_MS,
  STARTUP_UPDATE_CHECK_DELAY_MS,
  summarizeReleaseNotes,
  UpdateService,
  type TauriUpdateHandle,
  type UpdateDownloadEvent,
  type UpdateState,
} from '../src/update-service.js';

describe('UpdateService helpers', () => {
  it('computes clamped progress percentages and formats MB labels', () => {
    expect(computeProgressPct(0, 0)).toBe(0);
    expect(computeProgressPct(3_800_000, 9_100_000)).toBe(42);
    expect(computeProgressPct(10_000_000, 9_000_000)).toBe(100);

    expect(formatDownloadProgressLabel(3.8 * 1024 * 1024, 9.1 * 1024 * 1024, 42, 'fr')).toBe(
      'Téléchargement... 42% · 3.8 / 9.1 Mo',
    );
    expect(formatDownloadProgressLabel(2.5 * 1024 * 1024, 0, 0, 'fr')).toBe(
      'Téléchargement... 2.5 Mo',
    );
  });

  it('summarizes release notes while removing emojis, markdown noise, and SHA-256 footer', () => {
    const raw = `
### Nouveautés
- **Mise à jour en 1 clic** depuis les réglages 🚀
- Correction de *Well of Souls* sur 2 lignes

---
### Empreinte SHA-256
\`abcdef123456\`
`;
    const summary = summarizeReleaseNotes(raw);
    expect(summary).toBe(
      ['Nouveautés', '- Mise à jour en 1 clic depuis les réglages', '- Correction de Well of Souls sur 2 lignes'].join(
        '\n',
      ),
    );
    expect(summarizeReleaseNotes('   ')).toBeUndefined();
  });
});

describe('UpdateService state machine', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('transitions checking -> available -> downloading (progress) -> installing and flushes settings before relaunch', async () => {
    const order: string[] = [];
    const seenStatuses: Array<{ status: UpdateState['status']; pct: number }> = [];

    const handle: TauriUpdateHandle = {
      version: '1.7.0',
      body: '### Améliorations\n- Mise à jour silencieuse en 1 clic',
      async downloadAndInstall(onEvent?: (evt: UpdateDownloadEvent) => void): Promise<void> {
        onEvent?.({ event: 'Started', data: { contentLength: 1000 } });
        onEvent?.({ event: 'Progress', data: { chunkLength: 420 } });
        onEvent?.({ event: 'Progress', data: { chunkLength: 580 } });
        onEvent?.({ event: 'Finished' });
        order.push('downloaded-and-installed');
      },
      close: vi.fn(async () => {}),
    };

    const service = new UpdateService({
      currentVersion: '1.6.1',
      isTauriRuntime: () => true,
      checkUpdater: async () => handle,
      onBeforeRelaunch: async () => {
        order.push('flush-settings');
      },
      relaunch: async () => {
        order.push('relaunch');
      },
      now: () => 123_456,
    });

    service.subscribe((st) => {
      seenStatuses.push({ status: st.status, pct: st.progressPct });
    });

    const afterCheck = await service.checkForUpdates({ manual: true });
    expect(afterCheck.status).toBe('available');
    expect(afterCheck.latestVersion).toBe('1.7.0');
    expect(afterCheck.canInstallInApp).toBe(true);
    expect(afterCheck.usedFallback).toBe(false);
    expect(afterCheck.releaseNotes).toContain('Mise à jour silencieuse en 1 clic');
    expect(afterCheck.releaseUrl).toBe(
      'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.7.0',
    );
    expect(order).toEqual([]); // Never installs automatically on check

    const installed = await service.installAndRelaunch();
    expect(installed).toBe(true);
    expect(order).toEqual(['downloaded-and-installed', 'flush-settings', 'relaunch']);

    expect(seenStatuses).toEqual([
      { status: 'idle', pct: 0 },
      { status: 'checking', pct: 0 },
      { status: 'available', pct: 0 },
      { status: 'downloading', pct: 0 },
      { status: 'downloading', pct: 0 },
      { status: 'downloading', pct: 42 },
      { status: 'downloading', pct: 100 },
      { status: 'installing', pct: 100 },
      { status: 'installing', pct: 100 },
    ]);

    service.dispose();
  });

  it('falls back gracefully to GitHub Releases when Tauri updater fails (e.g. dev placeholder pubkey)', async () => {
    const service = new UpdateService({
      currentVersion: '1.6.1',
      isTauriRuntime: () => true,
      checkUpdater: async () => {
        throw new Error('Invalid pubkey base64');
      },
      fallbackCheck: async () => ({
        currentVersion: '1.6.1',
        latestVersion: '1.7.0',
        tagName: 'v1.7.0',
        releaseUrl: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.7.0',
        downloadUrl:
          'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.7.0/PoE2.Pricecheck_1.7.0_x64-setup.exe',
        hasUpdate: true,
        repo: 'kariamoss/poe2-pricecheck',
        checkedAt: 5000,
      }),
    });

    const state = await service.checkForUpdates({ manual: false });
    expect(state.status).toBe('available');
    expect(state.latestVersion).toBe('1.7.0');
    expect(state.canInstallInApp).toBe(false);
    expect(state.usedFallback).toBe(true);
    expect(state.downloadUrl).toBe(
      'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.7.0/PoE2.Pricecheck_1.7.0_x64-setup.exe',
    );
    expect(await service.installAndRelaunch()).toBe(false);
    service.dispose();
  });

  it('stays silent on background errors and surfaces a clear error on manual check failure', async () => {
    const service = new UpdateService({
      currentVersion: '1.6.1',
      isTauriRuntime: () => true,
      checkUpdater: async () => {
        throw new Error('Network offline');
      },
      fallbackCheck: async () => null,
    });

    const silentState = await service.checkForUpdates({ manual: false });
    expect(silentState.status).toBe('idle');
    expect(silentState.errorMessage).toBeUndefined();

    const manualState = await service.checkForUpdates({ manual: true });
    expect(manualState.status).toBe('error');
    expect(manualState.errorMessage).toContain('Network offline');
    expect(manualState.releaseUrl).toBe(
      'https://github.com/kariamoss/poe2-pricecheck/releases/latest',
    );
    service.dispose();
  });

  it('schedules silent check after ~8s then every 24h without ever auto-installing', async () => {
    vi.useFakeTimers();
    let checkCalls = 0;
    const downloadAndInstall = vi.fn(async () => {});
    const relaunch = vi.fn(async () => {});

    const service = new UpdateService({
      currentVersion: '1.6.1',
      isTauriRuntime: () => true,
      checkUpdater: async () => {
        checkCalls += 1;
        return {
          version: '1.8.0',
          downloadAndInstall,
        };
      },
      relaunch,
    });

    service.startBackgroundScheduler();
    service.startBackgroundScheduler(); // idempotent

    await vi.advanceTimersByTimeAsync(STARTUP_UPDATE_CHECK_DELAY_MS - 1);
    expect(checkCalls).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(checkCalls).toBe(1);
    expect(service.getState().status).toBe('available');
    expect(downloadAndInstall).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(PERIODIC_UPDATE_CHECK_INTERVAL_MS);
    expect(checkCalls).toBe(2);
    expect(downloadAndInstall).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();

    service.dispose();
  });

  it('preserves retryable state and manual link if downloadAndInstall fails', async () => {
    const service = new UpdateService({
      currentVersion: '1.6.1',
      isTauriRuntime: () => true,
      checkUpdater: async () => ({
        version: '1.7.0',
        async downloadAndInstall(onEvent) {
          onEvent?.({ event: 'Started', data: { contentLength: 2000 } });
          onEvent?.({ event: 'Progress', data: { chunkLength: 500 } });
          throw new Error('Signature verification failed');
        },
      }),
      relaunch: vi.fn(async () => {}),
    });

    service.setLocale('fr');
    await service.checkForUpdates({ manual: true });
    const ok = await service.installAndRelaunch();
    expect(ok).toBe(false);

    const state = service.getState();
    expect(state.status).toBe('error');
    expect(state.canInstallInApp).toBe(true);
    expect(state.latestVersion).toBe('1.7.0');
    expect(state.releaseUrl).toBe(
      'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.7.0',
    );
    expect(state.errorMessage).toBe('Vérification de signature indisponible sur cette build.');
    service.dispose();
  });
});
