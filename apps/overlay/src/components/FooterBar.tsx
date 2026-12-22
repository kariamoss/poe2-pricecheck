import { useEffect, useState } from 'react';
import type { TradeAuthStatus, TradeStaticCategory } from '@poe2-pricecheck/core';
import type { RateLimitSnapshot, ReadyEngineSnapshot } from '../services/pricecheck-service.js';
import type { UpdateState } from '../update-service.js';
import { buildRateLimitPresentation } from '../utils/rate-limit-display.js';
import { CurrencyConverterPopover } from './CurrencyConverterPopover.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { LockIcon, LockOffIcon, RefreshIcon } from './Icons.js';

export type FooterCacheState =
  | { status: 'loading'; message: string }
  | { status: 'ready'; snapshot: ReadyEngineSnapshot }
  | { status: 'error'; message: string };

interface FooterBarProps {
  cacheState: FooterCacheState;
  staticData?: TradeStaticCategory[];
  rateLimit: RateLimitSnapshot;
  authStatus: TradeAuthStatus;
  converterOpen: boolean;
  updateState?: UpdateState | undefined;
  onToggleConverter: () => void;
  onCloseConverter: () => void;
  onCopyValue: (text: string) => void;
  onOpenUpdateSettings: () => void;
  onOpenExpiredSessionSettings: () => void;
  onSync: () => void;
}

export function FooterBar({
  cacheState,
  staticData,
  rateLimit,
  authStatus,
  converterOpen,
  updateState,
  onToggleConverter,
  onCloseConverter,
  onCopyValue,
  onOpenUpdateSettings,
  onOpenExpiredSessionSettings,
  onSync,
}: FooterBarProps) {
  const [snapshotReceivedAtMs, setSnapshotReceivedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const now = Date.now();
    setSnapshotReceivedAtMs(now);
    setNowMs(now);
  }, [rateLimit]);

  const presentation = buildRateLimitPresentation(
    rateLimit,
    nowMs,
    snapshotReceivedAtMs,
    authStatus,
  );

  useEffect(() => {
    if (!presentation.hasActiveCounters) {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [presentation.hasActiveCounters]);

  const resolvedStatic =
    staticData ?? (cacheState.status === 'ready' ? cacheState.snapshot.staticData : undefined);

  const syncButton = (
    <button
      type="button"
      className={`icon-btn footer-sync-btn ${cacheState.status === 'loading' ? 'is-spinning' : ''}`}
      disabled={cacheState.status === 'loading'}
      onClick={onSync}
      title="Rafraîchir les taux poe.ninja & caches Trade2"
      aria-label="Rafraîchir les taux poe.ninja"
    >
      <RefreshIcon size={13} />
    </button>
  );

  return (
    <>
      {converterOpen && cacheState.status === 'ready' && (
        <CurrencyConverterPopover
          rates={cacheState.snapshot.rates}
          staticData={resolvedStatic}
          onCopyValue={onCopyValue}
          onClose={onCloseConverter}
        />
      )}
      <footer className="overlay-footer">
        <div className="footer-left">
          {cacheState.status === 'ready' && (
            <>
              <span className="status-dot dot-ready" />
              <span className="footer-league" title={cacheState.snapshot.league}>
                {cacheState.snapshot.league}
              </span>
              <span className="footer-sep">·</span>
              <button
                type="button"
                className={`footer-rate-btn mono ${converterOpen ? 'footer-rate-btn-active' : ''}`}
                onClick={onToggleConverter}
                title="Convertisseur rapide"
                aria-expanded={converterOpen}
                aria-label="Convertisseur rapide"
              >
                <span>1</span>
                <CurrencyIcon currency="divine" staticData={resolvedStatic} size={18} />
                <span>div = {Math.round(cacheState.snapshot.rates.divineInExalted)}</span>
                <CurrencyIcon currency="exalted" staticData={resolvedStatic} size={18} />
                <span>ex</span>
              </button>
              {syncButton}
            </>
          )}
          {cacheState.status === 'loading' && (
            <>
              <span className="status-dot dot-loading" />
              <span className="footer-league">{cacheState.message}</span>
              {syncButton}
            </>
          )}
          {cacheState.status === 'error' && (
            <>
              <span className="status-dot dot-error" />
              <span className="footer-league" title={cacheState.message}>
                Cache indisponible
              </span>
              {syncButton}
            </>
          )}
        </div>

        <div className="footer-right">
          {updateState?.latestVersion &&
            (updateState.status === 'available' ||
              updateState.status === 'downloading' ||
              updateState.status === 'installing') && (
            <button
              type="button"
              className="update-badge-btn mono"
              onClick={onOpenUpdateSettings}
              title="Ouvrir la section Mise à jour dans Réglages"
              aria-label={`Nouvelle version v${updateState.latestVersion} disponible — ouvrir la section Mise à jour`}
            >
              {updateState.status === 'downloading'
                ? `↑ ${updateState.progressPct}%`
                : updateState.status === 'installing'
                  ? '↑ ...'
                  : `↑ v${updateState.latestVersion}`}
            </button>
          )}

          {authStatus === 'configured' && (
            <span
              className="session-icon session-icon-configured"
              title="Session Trade2 configurée (vérification à la prochaine recherche)"
              aria-label="Session Trade2 configurée (vérification à la prochaine recherche)"
            >
              <LockIcon size={11} />
            </span>
          )}
          {authStatus === 'connected' && (
            <span
              className="session-icon session-icon-connected"
              title="Session Trade2 connectée"
              aria-label="Session Trade2 connectée"
            >
              <LockIcon size={11} />
            </span>
          )}
          {authStatus === 'expired' && (
            <button
              type="button"
              className="session-expired-btn"
              onClick={onOpenExpiredSessionSettings}
              title="Votre POESESSID a expiré ou a été refusé par GGG — cliquez pour le mettre à jour"
              aria-label="Session expirée — cliquez pour mettre à jour votre POESESSID"
            >
              <LockOffIcon size={11} />
              <span>Session expirée</span>
            </button>
          )}

          <div
            className={`rate-gauge rate-gauge-${presentation.level}`}
            title={presentation.tooltip}
            aria-label={presentation.tooltip.split('\n')[0]}
          >
            {presentation.level === 'ok' && presentation.barWidthPct === 0 ? (
              <span className="rate-gauge-dot gauge-ok" aria-hidden="true" />
            ) : (
              <div className="rate-gauge-track">
                <div
                  className={`rate-gauge-fill gauge-${presentation.level}`}
                  style={{ width: `${presentation.barWidthPct}%` }}
                />
              </div>
            )}
            <span
              className={`rate-gauge-label ${presentation.level === 'ok' ? '' : 'mono'} gauge-text-${presentation.level}`}
            >
              {presentation.displayText}
            </span>
          </div>
        </div>
      </footer>
    </>
  );
}
