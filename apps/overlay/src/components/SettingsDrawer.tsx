import { useEffect, useRef, useState } from 'react';
import {
  sanitizePoeSessId,
  type MetaWeights,
  type TradeAuthStatus,
  type TradeIndexedOption,
  type TradeLeague,
  type TradePriceOption,
  type TradeSearchStatus,
} from '@poe2-pricecheck/core';
import { getAutostartEnabled, setAutostartEnabled } from '../adapters/tauri-win32.js';
import { BUNDLED_META_WEIGHTS } from '../services/meta-weights-bundle.js';
import {
  DEFAULT_GITHUB_RELEASES_URL,
  formatDownloadProgressLabel,
  type UpdateState,
} from '../update-service.js';
import {
  parseMetaWeightsJson,
  type FontStylePreset,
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
  onSave: (next: UserSettings) => Promise<void>;
  onClose: () => void;
}

const UI_SCALES: UiScalePreset[] = [0.9, 1, 1.15, 1.3];

const MARGIN_PRESETS: Array<{ pct: FuzzyPresetPct; label: string }> = [
  { pct: 0, label: 'Exact' },
  { pct: 0.05, label: '-5%' },
  { pct: 0.1, label: '-10%' },
  { pct: 0.15, label: '-15%' },
];

function formatGeneratedAt(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) {
    return 'intégré';
  }
  return new Date(ms).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const AUTH_BADGE_LABELS: Record<TradeAuthStatus, string> = {
  connected: 'Connectée',
  expired: 'Expirée',
  configured: 'En attente',
  none: 'Mode invité',
};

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
  onSave,
  onClose,
}: SettingsDrawerProps) {
  const [league, setLeague] = useState<string>(settings.league ?? '');
  const [defaultPriceOption, setDefaultPriceOption] = useState<TradePriceOption>(
    settings.defaultPriceOption,
  );
  const [defaultStatus, setDefaultStatus] = useState<TradeSearchStatus>(settings.defaultStatus);
  const [defaultIndexed, setDefaultIndexed] = useState<TradeIndexedOption>(settings.defaultIndexed);
  const [defaultFuzzyPct, setDefaultFuzzyPct] = useState<FuzzyPresetPct>(settings.defaultFuzzyPct);
  const [uiScale, setUiScale] = useState<UiScalePreset>(settings.uiScale);
  const [fontStyle, setFontStyle] = useState<FontStylePreset>(settings.fontStyle);
  const [autoEstimateWellChoice1, setAutoEstimateWellChoice1] = useState<boolean>(
    settings.autoEstimateWellChoice1,
  );
  const [ritualPatientDevotion, setRitualPatientDevotion] = useState<boolean>(
    settings.ritualPatientDevotion,
  );
  const [showDetailedAffixBar, setShowDetailedAffixBar] = useState<boolean>(
    settings.showDetailedAffixBar,
  );
  const [autostart, setAutostart] = useState<boolean>(initialAutostartEnabled);
  const [autostartError, setAutostartError] = useState<string | null>(null);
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
    if (initialOpenAdvanced) {
      setAdvancedOpen(true);
    }
  }, [initialOpenAdvanced]);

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
      const parsed = parseMetaWeightsJson(content);
      if (!parsed.ok) {
        setWeightsFeedback({ tone: 'err', message: parsed.error });
        return;
      }
      setCustomWeights(parsed.weights);
      setCustomWeightsLabel(file.name);
      setPreviewMetaWeights(parsed.weights);
      setWeightsFeedback({
        tone: 'ok',
        message: `Importé : ${file.name} (v${parsed.weights.version} · ${parsed.weights.league})`,
      });
    };
    reader.onerror = () => {
      setWeightsFeedback({ tone: 'err', message: 'Impossible de lire ce fichier.' });
    };
    reader.readAsText(file);
  };

  const handleResetWeights = () => {
    setCustomWeights(undefined);
    setCustomWeightsLabel(undefined);
    setPreviewMetaWeights(BUNDLED_META_WEIGHTS);
    setWeightsFeedback({ tone: 'ok', message: 'Classement méta intégré restauré.' });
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
        message: `Synchronisé (${res.weights.league} · ${formatGeneratedAt(res.weights.generatedAt)})`,
      });
    } finally {
      setUpdatingRemote(false);
    }
  };

  const buildDraftSettings = (): UserSettings => {
    const next: UserSettings = {
      ...settings,
      defaultPriceOption,
      defaultStatus,
      defaultIndexed,
      defaultFuzzyPct,
      uiScale,
      fontStyle,
      autoEstimateWellChoice1,
      ritualPatientDevotion,
      showDetailedAffixBar,
      hasCompletedOnboarding: settings.hasCompletedOnboarding,
      launchWithWindows: autostart,
    };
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
          <h2 className="settings-title">Réglages</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Fermer les réglages"
            aria-label="Fermer les réglages"
          >
            <CloseIcon size={15} />
          </button>
        </div>

        <div className="settings-body">
          <div className="settings-body-content">
            <section className="settings-section" aria-labelledby="settings-sec-general">
              <h3 id="settings-sec-general" className="settings-section-title">
                Général
              </h3>

              <div className="setting-grid-2">
                <div className="setting-field">
                  <label className="setting-label" htmlFor="set-league">
                    Ligue active
                  </label>
                  <select
                    id="set-league"
                    className="setting-select"
                    value={league}
                    onChange={(e) => setLeague(e.target.value)}
                  >
                    <option value="">Auto ({activeLeague})</option>
                    {leagues.map((lg) => (
                      <option key={lg.id} value={lg.id}>
                        {lg.text || lg.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="setting-field">
                  <span className="setting-label">Taille de l'interface</span>
                  <div
                    className="segmented-control segmented-4"
                    role="group"
                    aria-label="Taille de l'interface"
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
                <span className="setting-label">Police d'affichage</span>
                <div
                  className="segmented-control segmented-2"
                  role="group"
                  aria-label="Police d'affichage"
                >
                  <button
                    type="button"
                    aria-pressed={fontStyle === 'poe2'}
                    className={`seg-btn ${fontStyle === 'poe2' ? 'seg-btn-active' : ''}`}
                    onClick={() => setFontStyle('poe2')}
                  >
                    Style PoE2 (Fontin)
                  </button>
                  <button
                    type="button"
                    aria-pressed={fontStyle === 'modern'}
                    className={`seg-btn ${fontStyle === 'modern' ? 'seg-btn-active' : ''}`}
                    onClick={() => setFontStyle('modern')}
                  >
                    Style Moderne
                  </button>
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
                  <span>Démarrer avec Windows (veille hors PoE2)</span>
                </label>
                <div className="setting-hint">
                  Démarre discrètement dans la zone de notification. Tant que PoE2 est fermé, Alt+E
                  reste inactif et aucune requête n'est envoyée.
                </div>
                {autostartError && (
                  <div className="weights-feedback feedback-err">{autostartError}</div>
                )}
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-sec-pricing">
              <h3 id="settings-sec-pricing" className="settings-section-title">
                Recherche de prix
              </h3>

              <div className="setting-grid-2">
                <div className="setting-field">
                  <label className="setting-label" htmlFor="set-status">
                    Type d'offres
                  </label>
                  <select
                    id="set-status"
                    className="setting-select"
                    value={defaultStatus}
                    onChange={(e) => setDefaultStatus(e.target.value as TradeSearchStatus)}
                  >
                    <option value="securable">Achat immédiat (Buyout)</option>
                    <option value="online">Vendeurs en ligne</option>
                    <option value="any">Toutes les offres</option>
                  </select>
                </div>

                <div className="setting-field">
                  <label className="setting-label" htmlFor="set-indexed">
                    Ancienneté des offres
                  </label>
                  <select
                    id="set-indexed"
                    className="setting-select"
                    value={defaultIndexed}
                    onChange={(e) => setDefaultIndexed(e.target.value as TradeIndexedOption)}
                  >
                    <option value="1day">1 jour</option>
                    <option value="3days">3 jours</option>
                    <option value="1week">1 semaine</option>
                    <option value="any">Sans limite</option>
                  </select>
                </div>
              </div>

              <div className="setting-field">
                <label className="setting-label" htmlFor="set-currency">
                  Devise des offres
                </label>
                <select
                  id="set-currency"
                  className="setting-select"
                  value={defaultPriceOption}
                  onChange={(e) => setDefaultPriceOption(e.target.value as TradePriceOption)}
                >
                  <option value="any">Toutes les devises (défaut)</option>
                  <option value="exalted_divine">Exalted / Divine</option>
                  <option value="exalted">Exalted uniquement</option>
                  <option value="divine">Divine uniquement</option>
                  <option value="chaos">Chaos uniquement</option>
                </select>
              </div>

              <div className="setting-field">
                <span className="setting-label">Marge sur les valeurs</span>
                <div
                  className="segmented-control segmented-4"
                  role="group"
                  aria-label="Marge sur les valeurs"
                >
                  {MARGIN_PRESETS.map((preset) => (
                    <button
                      key={preset.pct}
                      type="button"
                      aria-pressed={defaultFuzzyPct === preset.pct}
                      className={`seg-btn ${defaultFuzzyPct === preset.pct ? 'seg-btn-active' : ''}`}
                      onClick={() => setDefaultFuzzyPct(preset.pct)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="setting-hint">
                  Assouplit les valeurs minimales des affixes pour trouver plus d'offres
                  comparables.
                </div>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-sec-ingame">
              <h3 id="settings-sec-ingame" className="settings-section-title">
                Aides en jeu
              </h3>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-auto-well-choice1">
                  <input
                    id="set-auto-well-choice1"
                    type="checkbox"
                    checked={autoEstimateWellChoice1}
                    onChange={(e) => setAutoEstimateWellChoice1(e.target.checked)}
                  />
                  <span>Estimer automatiquement les bons choix du Well of Souls</span>
                </label>
                <div className="setting-hint">
                  Estime automatiquement le prix des meilleurs affixes détectés quand le quota API
                  est confortable. Les autres choix gardent le bouton « Estimer ».
                </div>
              </div>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-detailed-affix-bar">
                  <input
                    id="set-detailed-affix-bar"
                    type="checkbox"
                    checked={showDetailedAffixBar}
                    onChange={(e) => setShowDetailedAffixBar(e.target.checked)}
                  />
                  <span>Afficher le détail Préfixes / Suffixes</span>
                </label>
                <div className="setting-hint">
                  Affiche les scores de craft Préfixes et Suffixes au-dessus des affixes (sinon
                  résumés en pastille dans l'en-tête).
                </div>
              </div>

              <div className="setting-field">
                <label className="setting-toggle-row" htmlFor="set-ritual-patient-devotion">
                  <input
                    id="set-ritual-patient-devotion"
                    type="checkbox"
                    checked={ritualPatientDevotion}
                    onChange={(e) => setRitualPatientDevotion(e.target.checked)}
                  />
                  <span>Ritual : Patient Devotion (-50 % sur le report)</span>
                </label>
                <div className="setting-hint">
                  À activer si vous avez ce nœud sur votre arbre Atlas : divise par deux le coût de
                  report (Defer) estimé.
                </div>
              </div>
            </section>

            <section className="settings-advanced" aria-label="Options avancées">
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
                <span>Options avancées</span>
              </button>

              {advancedOpen && (
                <div id="settings-advanced-panel" className="settings-advanced-body">
                  <div className="setting-field">
                    <div className="setting-label-row">
                      <label className="setting-label" htmlFor="set-poesessid">
                        Session Trade2 (POESESSID — optionnel)
                      </label>
                      <span
                        className={`session-status-badge session-badge-${displayedAuthStatus}`}
                      >
                        {AUTH_BADGE_LABELS[displayedAuthStatus]}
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
                        placeholder="Optionnel — collé depuis votre navigateur"
                        onChange={(e) => setPoeSessId(e.target.value)}
                      />
                      {poeSessId && (
                        <button type="button" className="mini-btn" onClick={() => setPoeSessId('')}>
                          Effacer
                        </button>
                      )}
                    </div>
                    <div className="setting-hint">
                      Optionnel : permet des recherches multi-affixes plus précises sur le site
                      Trade2. Stocké uniquement sur votre PC.
                    </div>
                  </div>

                  <div className="setting-field">
                    <span className="setting-label">Données de classement méta</span>
                    <div className="setting-hint">
                      Synchronisées automatiquement pour la ligue active afin d'identifier les
                      affixes les plus recherchés.
                    </div>
                    <div className="weights-box">
                      <div className="weights-status-col">
                        <div className="weights-status">
                          {customWeights ? (
                            <span className="weights-active">
                              Fichier local :{' '}
                              <strong>{customWeightsLabel ?? `v${customWeights.version}`}</strong>
                            </span>
                          ) : isBundledFallback ? (
                            <span className="weights-default">
                              Table intégrée ({displayedWeights.league})
                            </span>
                          ) : (
                            <span className="weights-active">
                              Données synchronisées (<strong>{displayedWeights.league}</strong>)
                            </span>
                          )}
                        </div>
                        <div className="weights-meta-line">
                          Ligue : <span>{displayedWeights.league}</span> · Mise à jour :{' '}
                          <span>{formatGeneratedAt(displayedWeights.generatedAt)}</span>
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
                          <span>Importer un JSON</span>
                        </button>
                        {customWeights && (
                          <button type="button" className="mini-btn" onClick={handleResetWeights}>
                            Réinitialiser
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="remote-weights-row">
                      <label className="setting-sublabel" htmlFor="set-remote-meta-url">
                        Source de synchronisation (URL)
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
                          <span>{updatingRemote ? 'Sync…' : 'Mettre à jour'}</span>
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
                </div>
              )}
            </section>

            <section
              ref={updateSectionRef}
              className={`settings-section settings-update-card ${focusUpdateSection ? 'settings-update-card-highlight' : ''}`}
              aria-labelledby="settings-sec-update"
            >
              <div className="settings-update-header">
                <h3 id="settings-sec-update" className="settings-section-title">
                  Mise à jour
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
                  title="Vérifier maintenant les mises à jour disponibles"
                >
                  <RefreshIcon size={11} />
                  <span>{updateState.status === 'checking' ? 'Vérif…' : 'Vérifier'}</span>
                </button>
              </div>

              <div className="settings-update-status-line">
                <span className="settings-version-pill mono">v{appVersion}</span>
                {updateState.status === 'checking' && (
                  <span className="settings-uptodate-text">Vérification en cours…</span>
                )}
                {(updateState.status === 'idle' || updateState.status === 'up_to_date') && (
                  <span className="settings-uptodate-text">À jour</span>
                )}
                {updateState.status === 'available' && updateState.latestVersion && (
                  <span className="settings-update-text">
                    Nouvelle version <strong className="mono">v{updateState.latestVersion}</strong>{' '}
                    disponible
                  </span>
                )}
                {updateState.status === 'downloading' && (
                  <span className="settings-update-text mono">
                    {formatDownloadProgressLabel(
                      updateState.downloadedBytes,
                      updateState.totalBytes,
                      updateState.progressPct,
                    )}
                  </span>
                )}
                {updateState.status === 'installing' && (
                  <span className="settings-update-text">Installation et redémarrage…</span>
                )}
                {updateState.status === 'error' && (
                  <span className="weights-feedback feedback-err">
                    {updateState.errorMessage ?? 'Vérification impossible'}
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
                        ? 'Réessayer la mise à jour'
                        : 'Mettre à jour et relancer'}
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
                    title="Télécharger l'installeur depuis GitHub Releases"
                  >
                    <span>Télécharger manuellement</span>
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
                Guide rapide
              </button>
            </div>
          </div>
        </div>

        <div className="settings-footer">
          <button type="button" className="mini-btn" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </aside>
  );
}
