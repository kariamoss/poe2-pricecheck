import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  sanitizePoeSessId,
  type MetaWeights,
  type TradeAuthStatus,
  type TradeIndexedOption,
  type TradeLeague,
  type TradePriceOption,
  type TradeSearchStatus,
} from '@poe2-pricecheck/core';
import { useI18n, type LanguageSetting, type TranslationKey } from '../i18n/index.js';
import { getAutostartEnabled, setAutostartEnabled } from '../adapters/tauri-win32.js';
import { BUNDLED_META_WEIGHTS } from '../services/meta-weights-bundle.js';
import {
  DEFAULT_GITHUB_RELEASES_URL,
  formatDownloadProgressLabel,
  type UpdateState,
} from '../update-service.js';
import {
  parseMetaWeightsJson,
  type FuzzyPresetPct,
  type UiScalePreset,
  type UserSettings,
} from '../services/user-settings.js';
import {
  ChevronRightIcon,
  CloseIcon,
  ExternalLinkIcon,
  RefreshIcon,
  UploadIcon,
} from './Icons.js';

interface SettingsDrawerProps {
  settings: UserSettings;
  activeLeague: string;
  leagues: TradeLeague[];
  activeMetaWeights: MetaWeights;
  appVersion: string;
  autostartEnabled: boolean;
  authStatus: TradeAuthStatus;
  initialOpenAdvanced?: boolean;
  focusPoeSessId?: boolean;
  focusUpdateSection?: boolean;
  updateState: UpdateState;
  onRefreshRemoteWeights: (
    url: string,
  ) => Promise<{ ok: true; weights: MetaWeights } | { ok: false; error: string }>;
  onCheckUpdates: () => Promise<UpdateState>;
  onInstallUpdate: () => Promise<boolean>;
  onOpenReleaseUrl: (url: string) => void;
  onReopenOnboarding: () => void;
  onAutostartChange: (enabled: boolean) => void;
  onSwitchToAnonymous?: () => Promise<void>;
  onSave: (next: UserSettings) => Promise<void>;
  onClose: () => void;
}

const UI_SCALES: UiScalePreset[] = [0.85, 1, 1.15, 1.3];

const MARGIN_PRESETS: Array<{ pct: FuzzyPresetPct; label: string }> = [
  { pct: 0, label: 'Exact' },
  { pct: 0.05, label: '-5%' },
  { pct: 0.1, label: '-10%' },
  { pct: 0.15, label: '-15%' },
];

function formatGeneratedAt(iso: string, locale: 'en' | 'fr', builtInLabel: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) {
    return builtInLabel;
  }
  return new Date(ms).toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const AUTH_BADGE_KEYS: Record<TradeAuthStatus, TranslationKey> = {
  connected: 'settings.authConnected',
  expired: 'settings.authExpired',
  configured: 'settings.authConfigured',
  none: 'settings.authNone',
};

const LANGUAGE_OPTIONS: Array<{ value: LanguageSetting; labelKey: TranslationKey }> = [
  { value: 'auto', labelKey: 'settings.languageAuto' },
  { value: 'en', labelKey: 'settings.languageEn' },
  { value: 'fr', labelKey: 'settings.languageFr' },
];

export function SettingsDrawer({
  settings,
  activeLeague,
  leagues,
  activeMetaWeights,
  appVersion,
  autostartEnabled: initialAutostartEnabled,
  authStatus,
  initialOpenAdvanced = false,
  focusPoeSessId = false,
  focusUpdateSection = false,
  updateState,
  onRefreshRemoteWeights,
  onCheckUpdates,
  onInstallUpdate,
  onOpenReleaseUrl,
  onReopenOnboarding,
  onAutostartChange,
  onSwitchToAnonymous,
  onSave,
  onClose,
}: SettingsDrawerProps) {
  const { t, locale, languageSetting, setLanguageSetting } = useI18n();
  const [league, setLeague] = useState<string>(settings.league ?? '');
  const [defaultPriceOption, setDefaultPriceOption] = useState<TradePriceOption>(
    settings.defaultPriceOption,
  );
  const [defaultStatus, setDefaultStatus] = useState<TradeSearchStatus>(settings.defaultStatus);
  const [defaultIndexed, setDefaultIndexed] = useState<TradeIndexedOption>(settings.defaultIndexed);
  const [defaultFuzzyPct, setDefaultFuzzyPct] = useState<FuzzyPresetPct>(settings.defaultFuzzyPct);
  const [uiScale, setUiScale] = useState<UiScalePreset>(settings.uiScale);
  const [autoEstimateWellChoice1, setAutoEstimateWellChoice1] = useState<boolean>(
    settings.autoEstimateWellChoice1,
  );
  const [ritualPatientDevotion, setRitualPatientDevotion] = useState<boolean>(
    settings.ritualPatientDevotion,
  );
  const [showDetailedAffixBar, setShowDetailedAffixBar] = useState<boolean>(
    settings.showDetailedAffixBar,
  );
  const [ocrDebug, setOcrDebug] = useState<boolean>(settings.ocrDebug ?? false);
  const [stashAccountName, setStashAccountName] = useState<string>(
    settings.stashAccountName ?? '',
  );
  const [stashOnlyUnpriced, setStashOnlyUnpriced] = useState<boolean>(
    settings.stashOnlyUnpriced ?? true,
  );
  const [stashTrashThresholdEx, setStashTrashThresholdEx] = useState<string>(
    String(settings.stashTrashThresholdEx ?? 5),
  );
  const [stashHotkey, setStashHotkey] = useState<string>(settings.stashHotkey ?? 'Alt+W');
  const [autostart, setAutostart] = useState<boolean>(initialAutostartEnabled);
  const [autostartError, setAutostartError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'general' | 'pricing' | 'stash'>(() =>
    focusUpdateSection
      ? 'general'
      : initialOpenAdvanced || focusPoeSessId
        ? 'stash'
        : 'general',
  );
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(initialOpenAdvanced);
  const [poeSessId, setPoeSessId] = useState<string>(settings.poeSessId ?? '');
  const [customWeights, setCustomWeights] = useState<MetaWeights | undefined>(
    settings.customMetaWeights,
  );
  const [customWeightsLabel, setCustomWeightsLabel] = useState(settings.customMetaWeightsLabel);
  const [remoteMetaUrl, setRemoteMetaUrl] = useState<string>(settings.remoteMetaWeightsUrl ?? '');
  const [previewMetaWeights, setPreviewMetaWeights] = useState<MetaWeights>(activeMetaWeights);
  const [updatingRemote, setUpdatingRemote] = useState(false);
  const [weightsFeedback, setWeightsFeedback] = useState<{
    tone: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const poeSessIdInputRef = useRef<HTMLInputElement | null>(null);
  const updateSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (initialOpenAdvanced || focusPoeSessId) {
      setActiveTab('stash');
      setAdvancedOpen(true);
    }
  }, [focusPoeSessId, initialOpenAdvanced]);

  useEffect(() => {
    if (!focusPoeSessId || !advancedOpen) {
      return;
    }
    const rafId = requestAnimationFrame(() => {
      const input = poeSessIdInputRef.current;
      if (input) {
        input.scrollIntoView({ block: 'center' });
        input.focus();
        input.select();
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [advancedOpen, focusPoeSessId]);

  useEffect(() => {
    if (!focusUpdateSection) {
      return;
    }
    setActiveTab('general');
    const rafId = requestAnimationFrame(() => {
      updateSectionRef.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(rafId);
  }, [focusUpdateSection]);

  useEffect(() => {
    let mounted = true;
    void getAutostartEnabled().then((enabled) => {
      if (mounted) {
        setAutostart(enabled);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseMetaWeightsJson(content, locale);
      if (!parsed.ok) {
        setWeightsFeedback({ tone: 'err', message: parsed.error });
        return;
      }
      setCustomWeights(parsed.weights);
      setCustomWeightsLabel(file.name);
      setPreviewMetaWeights(parsed.weights);
      setWeightsFeedback({
        tone: 'ok',
        message: t('settings.weightsImported', {
          name: file.name,
          ver: parsed.weights.version,
          league: parsed.weights.league,
        }),
      });
    };
    reader.onerror = () => {
      setWeightsFeedback({ tone: 'err', message: t('settings.weightsReadError') });
    };
    reader.readAsText(file);
  };

  const handleResetWeights = () => {
    setCustomWeights(undefined);
    setCustomWeightsLabel(undefined);
    setPreviewMetaWeights(BUNDLED_META_WEIGHTS);
    setWeightsFeedback({ tone: 'ok', message: t('settings.weightsResetOk') });
  };

  const handleUpdateRemoteWeights = async () => {
    const targetUrl = remoteMetaUrl.trim();
    if (!targetUrl || updatingRemote) {
      return;
    }
    setUpdatingRemote(true);
    setWeightsFeedback(null);
    try {
      const res = await onRefreshRemoteWeights(targetUrl);
      if (!res.ok) {
        setWeightsFeedback({ tone: 'err', message: res.error });
        return;
      }
      setCustomWeights(undefined);
      setCustomWeightsLabel(undefined);
      setPreviewMetaWeights(res.weights);
      setWeightsFeedback({
        tone: 'ok',
        message: t('settings.weightsSyncOk', {
          league: res.weights.league,
          date: formatGeneratedAt(
            res.weights.generatedAt,
            locale,
            t('settings.weightsBuiltInDate'),
          ),
        }),
      });
    } finally {
      setUpdatingRemote(false);
    }
  };

  const buildDraftSettings = (): UserSettings => {
    const next: UserSettings = {
      ...settings,
      language: languageSetting,
      defaultPriceOption,
      defaultStatus,
      defaultIndexed,
      defaultFuzzyPct,
      uiScale,
      fontStyle: 'poe2',
      autoEstimateWellChoice1,
      ritualPatientDevotion,
      showDetailedAffixBar,
      ocrDebug,
      hasCompletedOnboarding: settings.hasCompletedOnboarding,
      launchWithWindows: autostart,
      stashOnlyUnpriced,
    };
    const trimmedStashAccount = stashAccountName.trim();
    if (trimmedStashAccount) {
      next.stashAccountName = trimmedStashAccount;
    } else {
      delete next.stashAccountName;
    }
    delete next.stashTabName;
    const parsedThreshold = Number(stashTrashThresholdEx.replace(',', '.'));
    next.stashTrashThresholdEx =
      Number.isFinite(parsedThreshold) && parsedThreshold >= 0
        ? Math.round(parsedThreshold * 100) / 100
        : 5;
    next.stashHotkey = stashHotkey.trim() || 'Alt+W';
    if (league.trim()) {
      next.league = league.trim();
    } else {
      delete next.league;
    }
    const cleanSess = sanitizePoeSessId(poeSessId);
    if (cleanSess) {
      next.poeSessId = cleanSess;
    } else {
      delete next.poeSessId;
    }
    next.remoteMetaWeightsUrl = remoteMetaUrl.trim();
    if (customWeights) {
      next.customMetaWeights = customWeights;
      if (customWeightsLabel) {
        next.customMetaWeightsLabel = customWeightsLabel;
      } else {
        delete next.customMetaWeightsLabel;
      }
    } else {
      delete next.customMetaWeights;
      delete next.customMetaWeightsLabel;
    }
    return next;
  };

  const handleManualCheckUpdates = async () => {
    if (
      updateState.status === 'checking' ||
      updateState.status === 'downloading' ||
      updateState.status === 'installing'
    ) {
      return;
    }
    await onCheckUpdates();
  };

  const handleStartInAppUpdate = async () => {
    if (updateState.status === 'downloading' || updateState.status === 'installing') {
      return;
    }
    // Flush any pending draft settings inside SettingsDrawer before installing & relaunching
    try {
      await setAutostartEnabled(autostart);
      onAutostartChange(autostart);
      await onSave(buildDraftSettings());
    } catch {
      // Do not block update if autostart sync fails; onBeforeRelaunch still flushes saved settings
    }
    await onInstallUpdate();
  };

  const handleSave = async () => {
    setSaving(true);
    setAutostartError(null);
    try {
      await setAutostartEnabled(autostart);
      onAutostartChange(autostart);
      await onSave(buildDraftSettings());
      onClose();
    } catch (err) {
      setAutostartError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const displayedWeights = customWeights ?? previewMetaWeights;
  const isBundledFallback =
    !customWeights &&
    (displayedWeights === BUNDLED_META_WEIGHTS || displayedWeights.source === 'default');

  const savedSanitizedSess = sanitizePoeSessId(settings.poeSessId);
  const draftSanitizedSess = sanitizePoeSessId(poeSessId);
  const displayedAuthStatus: TradeAuthStatus = !draftSanitizedSess
    ? 'none'
    : draftSanitizedSess !== savedSanitizedSess
      ? 'configured'
      : authStatus;

  return (
    <aside className="drawer-backdrop" onClick={onClose}>
      <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h2 className="settings-title">{t('settings.title')}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title={t('settings.closeTitle')}
            aria-label={t('settings.closeAria')}
          >
            <CloseIcon size={15} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label={t('settings.title')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            className={`settings-tab ${activeTab === 'general' ? 'settings-tab-active' : ''}`}
            onClick={() => setActiveTab('general')}
          >
            {t('settings.tabGeneral')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pricing'}
            className={`settings-tab ${activeTab === 'pricing' ? 'settings-tab-active' : ''}`}
            onClick={() => setActiveTab('pricing')}
          >
            {t('settings.tabPricing')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stash'}
            className={`settings-tab ${activeTab === 'stash' ? 'settings-tab-active' : ''}`}
            onClick={() => setActiveTab('stash')}
          >
            {t('settings.tabStash')}
          </button>
        </div>

        <div className="settings-body">
          <div className="settings-body-content">
            {activeTab === 'general' && (
              <>
            <section className="settings-section" aria-labelledby="settings-sec-general">
              <h3 id="settings-sec-general" className="settings-section-title">
                {t('settings.secGeneral')}
              </h3>

              <div className="setting-field">
                <span className="setting-label">{t('settings.languageLabel')}</span>
                <div
                  className="segmented-control segmented-3"
                  role="group"
                  aria-label={t('settings.languageLabel')}
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={languageSetting === opt.value}
                      className={`seg-btn ${languageSetting === opt.value ? 'seg-btn-active' : ''}`}
                      onClick={() => setLanguageSetting(opt.value)}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-grid-2">
                <div className="setting-field">
                  <label className="setting-label" htmlFor="set-league">
                    {t('settings.leagueLabel')}
                  </label>
                  <select
                    id="set-league"
                    className="setting-select"
                    value={league}
                    onChange={(e) => setLeague(e.target.value)}
                  >
                    <option value="">{t('settings.leagueAuto', { league: activeLeague })}</option>
                    {leagues.map((lg) => (
                      <option key={lg.id} value={lg.id}>
                        {lg.text || lg.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="setting-field">
                  <span className="setting-label">{t('settings.uiScaleLabel')}</span>
                  <div
                    className="segmented-control segmented-4"
                    role="group"
                    aria-label={t('settings.uiScaleLabel')}
                  >
                    {UI_SCALES.map((scaleVal) => (
                      <button
                        key={scaleVal}
                        type="button"
                        aria-pressed={uiScale === scaleVal}
                        className={`seg-btn ${uiScale === scaleVal ? 'seg-btn-active' : ''}`}
                        onClick={() => setUiScale(scaleVal)}
                      >
                        {Math.round(scaleVal * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-windows-autostart">
                  <input
                    id="set-windows-autostart"
                    type="checkbox"
                    checked={autostart}
                    onChange={(e) => setAutostart(e.target.checked)}
                  />
                  <span>{t('settings.autostartLabel')}</span>
                </label>
                <div className="setting-hint">{t('settings.autostartHint')}</div>
                {autostartError && (
                  <div className="weights-feedback feedback-err">{autostartError}</div>
                )}
              </div>
            </section>

            <section
              ref={updateSectionRef}
              className={`settings-section settings-update-card ${focusUpdateSection ? 'settings-update-card-highlight' : ''}`}
              aria-labelledby="settings-sec-update"
            >
              <div className="settings-update-header">
                <h3 id="settings-sec-update" className="settings-section-title">
                  {t('settings.secUpdate')}
                </h3>
                <button
                  type="button"
                  className="mini-btn settings-download-btn"
                  disabled={
                    updateState.status === 'checking' ||
                    updateState.status === 'downloading' ||
                    updateState.status === 'installing'
                  }
                  onClick={() => void handleManualCheckUpdates()}
                  title={t('settings.checkTitle')}
                >
                  <RefreshIcon size={11} />
                  <span>
                    {updateState.status === 'checking'
                      ? t('settings.checkingShort')
                      : t('settings.checkBtn')}
                  </span>
                </button>
              </div>

              <div className="settings-update-status-line">
                <span className="settings-version-pill mono">v{appVersion}</span>
                {updateState.status === 'checking' && (
                  <span className="settings-uptodate-text">{t('settings.checkingStatus')}</span>
                )}
                {(updateState.status === 'idle' || updateState.status === 'up_to_date') && (
                  <span className="settings-uptodate-text">{t('settings.upToDate')}</span>
                )}
                {updateState.status === 'available' && updateState.latestVersion && (
                  <span className="settings-update-text">
                    {t('settings.newVersionAvailable')}
                    <strong className="mono">v{updateState.latestVersion}</strong>
                    {t('settings.newVersionSuffix')}
                  </span>
                )}
                {updateState.status === 'downloading' && (
                  <span className="settings-update-text mono">
                    {formatDownloadProgressLabel(
                      updateState.downloadedBytes,
                      updateState.totalBytes,
                      updateState.progressPct,
                      locale,
                    )}
                  </span>
                )}
                {updateState.status === 'installing' && (
                  <span className="settings-update-text">{t('settings.installingRestart')}</span>
                )}
                {updateState.status === 'error' && (
                  <span className="weights-feedback feedback-err">
                    {updateState.errorMessage ?? t('settings.checkFailed')}
                  </span>
                )}
              </div>

              {(updateState.status === 'downloading' || updateState.status === 'installing') && (
                <div
                  className="update-progress-track"
                  role="progressbar"
                  aria-valuenow={updateState.progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`update-progress-fill ${updateState.status === 'installing' ? 'update-progress-fill-installing' : ''}`}
                    style={{ width: `${Math.max(4, updateState.progressPct)}%` }}
                  />
                </div>
              )}

              {updateState.releaseNotes &&
                (updateState.status === 'available' ||
                  updateState.status === 'downloading' ||
                  updateState.status === 'installing') && (
                  <div className="settings-update-notes">{updateState.releaseNotes}</div>
                )}

              {(updateState.status === 'available' || updateState.status === 'error') && (
                <div className="settings-update-actions">
                  {updateState.canInstallInApp && (
                    <button
                      type="button"
                      className="primary-btn settings-update-install-btn"
                      onClick={() => void handleStartInAppUpdate()}
                    >
                      {updateState.status === 'error'
                        ? t('settings.retryUpdate')
                        : t('settings.installRestart')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="settings-manual-dl-link"
                    onClick={() =>
                      onOpenReleaseUrl(
                        updateState.downloadUrl ??
                          updateState.releaseUrl ??
                          DEFAULT_GITHUB_RELEASES_URL,
                      )
                    }
                    title={t('settings.manualDlTitle')}
                  >
                    <span>{t('settings.manualDl')}</span>
                    <ExternalLinkIcon size={11} />
                  </button>
                </div>
              )}
            </section>

            <div className="settings-about-row">
              <span className="settings-uptodate-text">PoE2 Pricecheck</span>
              <button
                type="button"
                className="settings-guide-link"
                onClick={onReopenOnboarding}
              >
                {t('settings.quickGuide')}
              </button>
            </div>
              </>
            )}

            {activeTab === 'pricing' && (
              <>
            <section className="settings-section" aria-labelledby="settings-sec-pricing">
              <h3 id="settings-sec-pricing" className="settings-section-title">
                {t('settings.secPricing')}
              </h3>

              <div className="setting-grid-2">
                <div className="setting-field">
                  <label className="setting-label" htmlFor="set-status">
                    {t('settings.statusLabel')}
                  </label>
                  <select
                    id="set-status"
                    className="setting-select"
                    value={defaultStatus}
                    onChange={(e) => setDefaultStatus(e.target.value as TradeSearchStatus)}
                  >
                    <option value="securable">{t('settings.statusSecurable')}</option>
                    <option value="online">{t('settings.statusOnline')}</option>
                    <option value="any">{t('settings.statusAny')}</option>
                  </select>
                </div>

                <div className="setting-field">
                  <label className="setting-label" htmlFor="set-indexed">
                    {t('settings.indexedLabel')}
                  </label>
                  <select
                    id="set-indexed"
                    className="setting-select"
                    value={defaultIndexed}
                    onChange={(e) => setDefaultIndexed(e.target.value as TradeIndexedOption)}
                  >
                    <option value="1day">{t('settings.indexed1d')}</option>
                    <option value="3days">{t('settings.indexed3d')}</option>
                    <option value="1week">{t('settings.indexed1w')}</option>
                    <option value="any">{t('settings.indexedAny')}</option>
                  </select>
                </div>
              </div>

              <div className="setting-field">
                <label className="setting-label" htmlFor="set-currency">
                  {t('settings.currencyLabel')}
                </label>
                <select
                  id="set-currency"
                  className="setting-select"
                  value={defaultPriceOption}
                  onChange={(e) => setDefaultPriceOption(e.target.value as TradePriceOption)}
                >
                  <option value="any">{t('settings.currencyAny')}</option>
                  <option value="exalted_divine">{t('settings.currencyExDiv')}</option>
                  <option value="exalted">{t('settings.currencyEx')}</option>
                  <option value="divine">{t('settings.currencyDiv')}</option>
                  <option value="chaos">{t('settings.currencyChaos')}</option>
                </select>
              </div>

              <div className="setting-field">
                <span className="setting-label">{t('settings.marginLabel')}</span>
                <div
                  className="segmented-control segmented-4"
                  role="group"
                  aria-label={t('settings.marginLabel')}
                >
                  {MARGIN_PRESETS.map((preset) => (
                    <button
                      key={preset.pct}
                      type="button"
                      aria-pressed={defaultFuzzyPct === preset.pct}
                      className={`seg-btn ${defaultFuzzyPct === preset.pct ? 'seg-btn-active' : ''}`}
                      onClick={() => setDefaultFuzzyPct(preset.pct)}
                    >
                      {preset.pct === 0 ? t('filter.presetExact') : preset.label}
                    </button>
                  ))}
                </div>
                <div className="setting-hint">{t('settings.marginHint')}</div>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-sec-ingame">
              <h3 id="settings-sec-ingame" className="settings-section-title">
                {t('settings.secIngame')}
              </h3>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-auto-well-choice1">
                  <input
                    id="set-auto-well-choice1"
                    type="checkbox"
                    checked={autoEstimateWellChoice1}
                    onChange={(e) => setAutoEstimateWellChoice1(e.target.checked)}
                  />
                  <span>{t('settings.autoWellLabel')}</span>
                </label>
                <div className="setting-hint">{t('settings.autoWellHint')}</div>
              </div>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-detailed-affix-bar">
                  <input
                    id="set-detailed-affix-bar"
                    type="checkbox"
                    checked={showDetailedAffixBar}
                    onChange={(e) => setShowDetailedAffixBar(e.target.checked)}
                  />
                  <span>{t('settings.detailedAffixLabel')}</span>
                </label>
                <div className="setting-hint">{t('settings.detailedAffixHint')}</div>
              </div>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-ritual-patient-devotion">
                  <input
                    id="set-ritual-patient-devotion"
                    type="checkbox"
                    checked={ritualPatientDevotion}
                    onChange={(e) => setRitualPatientDevotion(e.target.checked)}
                  />
                  <span>{t('settings.ritualPatientLabel')}</span>
                </label>
                <div className="setting-hint">{t('settings.ritualPatientHint')}</div>
              </div>
            </section>
              </>
            )}

            {activeTab === 'stash' && (
              <>
            <section className="settings-section" aria-labelledby="settings-sec-stash">
              <h3 id="settings-sec-stash" className="settings-section-title">
                {t('settings.secStash')}
              </h3>

              <div className="setting-field">
                <label className="setting-label" htmlFor="set-stash-account">
                  {t('settings.stashAccountLabel')}
                </label>
                <input
                  id="set-stash-account"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  className="setting-input"
                  value={stashAccountName}
                  placeholder={t('settings.stashAccountPlaceholder')}
                  onChange={(e) => setStashAccountName(e.target.value)}
                />
              </div>

              <div className="setting-field">
                <label className="setting-label" htmlFor="set-stash-hotkey">
                  {t('settings.stashHotkeyLabel')}
                </label>
                <input
                  id="set-stash-hotkey"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  className="setting-input mono"
                  value={stashHotkey}
                  placeholder="Alt+W"
                  onChange={(e) => setStashHotkey(e.target.value)}
                />
                <div className="setting-hint">{t('settings.stashHotkeyHint')}</div>
              </div>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-stash-only-unpriced">
                  <input
                    id="set-stash-only-unpriced"
                    type="checkbox"
                    checked={stashOnlyUnpriced}
                    onChange={(e) => setStashOnlyUnpriced(e.target.checked)}
                  />
                  <span>{t('settings.stashOnlyUnpricedLabel')}</span>
                </label>
                <div className="setting-hint">{t('settings.stashOnlyUnpricedHint')}</div>
              </div>
            </section>

            <section className="settings-advanced" aria-label={t('settings.advancedToggle')}>
              <button
                type="button"
                className="settings-advanced-toggle"
                aria-expanded={advancedOpen}
                aria-controls="settings-advanced-panel"
                onClick={() => setAdvancedOpen((prev) => !prev)}
              >
                <ChevronRightIcon
                  size={13}
                  className={`advanced-chevron ${advancedOpen ? 'advanced-chevron-open' : ''}`}
                />
                <span>{t('settings.advancedToggle')}</span>
              </button>

              {advancedOpen && (
                <div id="settings-advanced-panel" className="settings-advanced-body">
                  <div className="setting-field">
                    <label className="setting-label" htmlFor="set-stash-threshold">
                      {t('settings.stashThresholdLabel')}
                    </label>
                    <input
                      id="set-stash-threshold"
                      type="number"
                      min={0}
                      step={0.5}
                      className="setting-input mono"
                      value={stashTrashThresholdEx}
                      onChange={(e) => setStashTrashThresholdEx(e.target.value)}
                    />
                    <div className="setting-hint">{t('settings.stashThresholdHint')}</div>
                  </div>

                  <div className="setting-field">
                    <div className="setting-label-row">
                      <label className="setting-label" htmlFor="set-poesessid">
                        {t('settings.sessionLabel')}
                      </label>
                      <span
                        className={`session-status-badge session-badge-${displayedAuthStatus}`}
                      >
                        {t(AUTH_BADGE_KEYS[displayedAuthStatus])}
                      </span>
                    </div>
                    <div className="setting-input-row">
                      <input
                        ref={poeSessIdInputRef}
                        id="set-poesessid"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        className="setting-input mono"
                        value={poeSessId}
                        placeholder={t('settings.sessionPlaceholder')}
                        onChange={(e) => setPoeSessId(e.target.value)}
                      />
                      {poeSessId && (
                        <button type="button" className="mini-btn" onClick={() => setPoeSessId('')}>
                          {t('settings.clearBtn')}
                        </button>
                      )}
                    </div>
                    {(displayedAuthStatus === 'expired' || Boolean(settings.poeSessId)) &&
                      onSwitchToAnonymous && (
                        <div className="session-anon-row">
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => {
                              setPoeSessId('');
                              void onSwitchToAnonymous();
                            }}
                          >
                            {t('settings.switchAnonymousBtn')}
                          </button>
                        </div>
                      )}
                    <div className="setting-hint">{t('settings.sessionHint')}</div>
                    <div className="session-anon-row">
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => {
                          void invoke('trade_log_open_dir').catch(() => {
                            // Ignore outside Tauri runtime
                          });
                        }}
                      >
                        {t('settings.openLogsBtn')}
                      </button>
                    </div>
                    <div className="setting-hint">{t('settings.openLogsHint')}</div>
                  </div>

                  <div className="setting-field">
                    <span className="setting-label">{t('settings.metaWeightsLabel')}</span>
                    <div className="setting-hint">{t('settings.metaWeightsHint')}</div>
                    <div className="weights-box">
                      <div className="weights-status-col">
                        <div className="weights-status">
                          {customWeights ? (
                            <span className="weights-active">
                              {t('settings.weightsLocal')}
                              <strong>{customWeightsLabel ?? `v${customWeights.version}`}</strong>
                            </span>
                          ) : isBundledFallback ? (
                            <span className="weights-default">
                              {t('settings.weightsBundled', { league: displayedWeights.league })}
                            </span>
                          ) : (
                            <span className="weights-active">
                              {t('settings.weightsSynced')}
                              <strong>{displayedWeights.league}</strong>)
                            </span>
                          )}
                        </div>
                        <div className="weights-meta-line">
                          {t('settings.weightsMetaLine', {
                            league: displayedWeights.league,
                            date: formatGeneratedAt(
                              displayedWeights.generatedAt,
                              locale,
                              t('settings.weightsBuiltInDate'),
                            ),
                          })}
                        </div>
                      </div>
                      <div className="weights-actions">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".json,application/json"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              handleImportFile(file);
                            }
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          className="mini-btn"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <UploadIcon size={12} />
                          <span>{t('settings.importJson')}</span>
                        </button>
                        {customWeights && (
                          <button type="button" className="mini-btn" onClick={handleResetWeights}>
                            {t('settings.resetWeights')}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="remote-weights-row">
                      <label className="setting-sublabel" htmlFor="set-remote-meta-url">
                        {t('settings.remoteUrlLabel')}
                      </label>
                      <div className="setting-input-row">
                        <input
                          id="set-remote-meta-url"
                          type="url"
                          autoComplete="off"
                          spellCheck={false}
                          className="setting-input mono"
                          value={remoteMetaUrl}
                          placeholder="https://raw.githubusercontent.com/.../meta-weights.json"
                          onChange={(e) => setRemoteMetaUrl(e.target.value)}
                        />
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={!remoteMetaUrl.trim() || updatingRemote}
                          onClick={() => void handleUpdateRemoteWeights()}
                        >
                          <RefreshIcon size={12} />
                          <span>{updatingRemote ? 'Sync...' : t('settings.updateBtn')}</span>
                        </button>
                      </div>
                    </div>

                    {weightsFeedback && (
                      <div
                        className={`weights-feedback ${
                          weightsFeedback.tone === 'err' ? 'feedback-err' : 'feedback-ok'
                        }`}
                      >
                        {weightsFeedback.message}
                      </div>
                    )}
                  </div>

                  <div className="setting-field">
                    <label className="setting-toggle-row" htmlFor="set-ocr-debug">
                      <input
                        id="set-ocr-debug"
                        type="checkbox"
                        checked={ocrDebug}
                        onChange={(e) => setOcrDebug(e.target.checked)}
                      />
                      <span>{t('settings.ocrDebugLabel')}</span>
                    </label>
                    <div className="setting-hint">{t('settings.ocrDebugHint')}</div>
                  </div>
                </div>
              )}
            </section>
              </>
            )}
          </div>
        </div>

        <div className="settings-footer">
          <button type="button" className="mini-btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </div>
    </aside>
  );
}
