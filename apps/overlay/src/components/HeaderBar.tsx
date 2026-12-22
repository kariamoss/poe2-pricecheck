import type { AffixBalanceSummary, ItemRarity, ParsedItem } from '@poe2-pricecheck/core';
import {
  BalanceIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PinIcon,
  RecombinatorIcon,
  SettingsIcon,
} from './Icons.js';

interface HeaderBarProps {
  item: ParsedItem | undefined;
  affixBalance?: AffixBalanceSummary | null | undefined;
  showDetailedAffixBar?: boolean | undefined;
  isPinned: boolean;
  settingsOpen: boolean;
  exchangeOpen?: boolean;
  exchangeTabLabel?: string | undefined;
  exchangeBackLabel?: string | undefined;
  orderbookOpen?: boolean;
  orderbookSubtitle?: string | undefined;
  isHomeMode?: boolean;
  appVersion?: string | undefined;
  recombinatorOpen: boolean;
  recombinatorTarget?: { displayName: string; partnerCount: number } | null | undefined;
  historyCount: number;
  historyIndex: number;
  prevItemName?: string | undefined;
  nextItemName?: string | undefined;
  onHistoryPrev: () => void;
  onHistoryNext: () => void;
  onToggleExchange?: () => void;
  onBackFromExchange?: () => void;
  onToggleRecombinator: () => void;
  onTogglePin: () => void;
  onToggleSettings: () => void;
  onClose: () => void;
}

function rarityClassName(rarity: ItemRarity): string {
  switch (rarity) {
    case 'Unique':
      return 'rarity-unique';
    case 'Rare':
      return 'rarity-rare';
    case 'Magic':
      return 'rarity-magic';
    case 'Currency':
      return 'rarity-currency';
    case 'Gem':
      return 'rarity-gem';
    default:
      return 'rarity-normal';
  }
}

interface StateBadge {
  key: string;
  label: string;
  tone: 'danger' | 'fractured' | 'desecrated' | 'warn';
}

function getActiveStateBadges(item: ParsedItem): StateBadge[] {
  const badges: StateBadge[] = [];
  if (item.states.doubleCorrupted) {
    badges.push({ key: 'doubleCorrupted', label: '2× Corrupted', tone: 'danger' });
  } else if (item.states.corrupted) {
    badges.push({ key: 'corrupted', label: 'Corrupted', tone: 'danger' });
  }
  if (item.states.fractured) {
    badges.push({ key: 'fractured', label: 'Fractured', tone: 'fractured' });
  }
  if (item.states.desecrated) {
    badges.push({ key: 'desecrated', label: 'Desecrated', tone: 'desecrated' });
  }
  if (item.states.unidentified) {
    badges.push({ key: 'unidentified', label: 'Unidentified', tone: 'warn' });
  }
  if (item.states.mirrored) {
    badges.push({ key: 'mirrored', label: 'Mirrored', tone: 'warn' });
  }
  if (item.states.sanctified) {
    badges.push({ key: 'sanctified', label: 'Sanctified', tone: 'warn' });
  }
  return badges;
}

export function HeaderBar({
  item,
  affixBalance,
  showDetailedAffixBar,
  isPinned,
  settingsOpen,
  exchangeOpen = false,
  exchangeTabLabel,
  exchangeBackLabel,
  orderbookOpen = false,
  orderbookSubtitle,
  isHomeMode = false,
  appVersion,
  recombinatorOpen,
  recombinatorTarget,
  historyCount,
  historyIndex,
  prevItemName,
  nextItemName,
  onHistoryPrev,
  onHistoryNext,
  onToggleExchange,
  onBackFromExchange,
  onToggleRecombinator,
  onTogglePin,
  onToggleSettings,
  onClose,
}: HeaderBarProps) {
  const isExchangeMode = exchangeOpen || orderbookOpen;
  const isNeutralHeader = isExchangeMode || isHomeMode;
  const primaryTitle = orderbookOpen
    ? 'OFFRES LIVE'
    : exchangeOpen
      ? 'CURRENCY EXCHANGE'
      : isHomeMode
        ? 'POE2 PRICECHECK'
        : item
          ? item.name || item.typeLine
          : 'POE2 PRICECHECK';
  const showBaseInSubtitle = !isNeutralHeader && Boolean(item?.name && item.typeLine);
  const raritySlug = isNeutralHeader ? 'currency' : item ? item.rarity.toLowerCase() : 'normal';

  const subtitleParts: string[] = [];
  if (!isNeutralHeader && item) {
    if (showBaseInSubtitle) {
      subtitleParts.push(item.typeLine);
    }
    if (item.itemLevel !== undefined) {
      subtitleParts.push(`iLvl ${item.itemLevel}`);
    } else if (item.stackSize && item.stackSize.current > 1) {
      subtitleParts.push(`Stack ×${item.stackSize.current}`);
    }
  }

  const badges = !isNeutralHeader && item ? getActiveStateBadges(item) : [];
  const showAffixPill = !isNeutralHeader && Boolean(affixBalance && !showDetailedAffixBar);
  const affixPillTooltip = affixBalance
    ? `Préfixes ${affixBalance.prefixes.totalScore.toFixed(1)} (${affixBalance.prefixes.used}/${affixBalance.prefixes.max}) · Suffixes ${affixBalance.suffixes.totalScore.toFixed(1)} (${affixBalance.suffixes.used}/${affixBalance.suffixes.max}) — ${affixBalance.craftNote}`
    : undefined;

  return (
    <header
      className={`overlay-header poe-cartouche poe-cartouche-${raritySlug}`}
      data-tauri-drag-region
    >
      <div className="header-identity" data-tauri-drag-region>
        <div className="header-title-row" data-tauri-drag-region>
          <h1
            className={`item-title ${
              isNeutralHeader ? 'rarity-currency' : item ? rarityClassName(item.rarity) : 'rarity-normal'
            }`}
            title={
              orderbookOpen
                ? 'Offres live PoE2 (Alt + E)'
                : exchangeOpen
                  ? 'Compagnon Currency Exchange PoE2'
                  : isHomeMode
                    ? 'PoE2 Pricecheck'
                    : item?.name
                      ? `${item.name} — ${item.typeLine}`
                      : primaryTitle
            }
            data-tauri-drag-region
          >
            {primaryTitle}
          </h1>
        </div>
        {isHomeMode && !isExchangeMode ? (
          appVersion ? (
            <div className="header-sub-row" data-tauri-drag-region>
              <span className="item-subtitle-text mono" data-tauri-drag-region>
                v{appVersion}
              </span>
            </div>
          ) : null
        ) : orderbookOpen ? (
          <div className="header-sub-row" data-tauri-drag-region>
            <span className="item-subtitle-text" data-tauri-drag-region>
              {orderbookSubtitle ?? 'Currency Exchange'}
            </span>
          </div>
        ) : exchangeOpen ? (
          <div className="header-sub-row" data-tauri-drag-region>
            {exchangeBackLabel && onBackFromExchange ? (
              <button
                type="button"
                className="header-back-btn"
                onClick={onBackFromExchange}
                title={`Retourner à ${exchangeBackLabel}`}
              >
                <ChevronLeftIcon size={11} />
                <span>Retour à {exchangeBackLabel}</span>
              </button>
            ) : (
              <span className="item-subtitle-text" data-tauri-drag-region>
                {exchangeTabLabel ?? 'Compagnon Alva / Ange · Alt+C'}
              </span>
            )}
          </div>
        ) : (
          (subtitleParts.length > 0 || badges.length > 0 || showAffixPill) && (
            <div className="header-sub-row" data-tauri-drag-region>
              {subtitleParts.length > 0 && (
                <span className="item-subtitle-text" data-tauri-drag-region>
                  {subtitleParts.join(' · ')}
                </span>
              )}
              {showAffixPill && affixBalance && (
                <span
                  className={`affix-balance-pill mono ${
                    affixBalance.dominant !== 'balanced' ? 'affix-balance-pill-dom' : ''
                  }`}
                  title={affixPillTooltip}
                >
                  {affixBalance.prefixes.used}P/{affixBalance.suffixes.used}S
                </span>
              )}
              {badges.map((b) => (
                <span key={b.key} className={`state-badge state-${b.tone}`}>
                  {b.label}
                </span>
              ))}
            </div>
          )
        )}
      </div>

      <div className="header-actions">
        {!isNeutralHeader && historyCount >= 2 && (
          <div className="history-pager" role="group" aria-label="Historique des objets">
            <button
              type="button"
              className="icon-btn history-nav-btn"
              disabled={historyIndex <= 0}
              onClick={onHistoryPrev}
              title={
                prevItemName
                  ? `Objet précédent : ${prevItemName}`
                  : 'Aucun objet précédent'
              }
              aria-label={
                prevItemName
                  ? `Objet précédent : ${prevItemName}`
                  : 'Aucun objet précédent'
              }
            >
              <ChevronLeftIcon size={12} />
            </button>
            <span className="history-count mono">
              {historyIndex + 1}/{historyCount}
            </span>
            <button
              type="button"
              className="icon-btn history-nav-btn"
              disabled={historyIndex >= historyCount - 1}
              onClick={onHistoryNext}
              title={
                nextItemName
                  ? `Objet suivant : ${nextItemName}`
                  : 'Aucun objet suivant'
              }
              aria-label={
                nextItemName
                  ? `Objet suivant : ${nextItemName}`
                  : 'Aucun objet suivant'
              }
            >
              <ChevronRightIcon size={12} />
            </button>
          </div>
        )}
        {!isNeutralHeader && recombinatorTarget && (
          <button
            type="button"
            className={`icon-btn icon-btn-recomb ${recombinatorOpen ? 'icon-btn-active' : ''}`}
            onClick={onToggleRecombinator}
            title={
              recombinatorTarget.partnerCount > 1
                ? `Recombiner avec ${recombinatorTarget.displayName} (+${recombinatorTarget.partnerCount - 1})`
                : `Recombiner avec ${recombinatorTarget.displayName}`
            }
            aria-pressed={recombinatorOpen}
            aria-label="Analyseur Recombinateur"
          >
            <RecombinatorIcon size={14} />
          </button>
        )}
        {onToggleExchange && (
          <button
            type="button"
            className={`icon-btn ${exchangeOpen ? 'icon-btn-active' : ''}`}
            onClick={onToggleExchange}
            title="Currency Exchange (Alt+C)"
            aria-pressed={exchangeOpen}
            aria-label="Currency Exchange"
          >
            <BalanceIcon size={14} />
          </button>
        )}
        <button
          type="button"
          className={`icon-btn ${isPinned ? 'icon-btn-active' : ''}`}
          onClick={onTogglePin}
          title={
            isPinned
              ? 'Épinglé (ne se masque pas à la perte de focus) — cliquer pour détacher'
              : 'Épingler la fenêtre'
          }
          aria-pressed={isPinned}
          aria-label="Épingler"
        >
          <PinIcon size={14} />
        </button>
        <button
          type="button"
          className={`icon-btn ${settingsOpen ? 'icon-btn-active' : ''}`}
          onClick={onToggleSettings}
          title="Réglages"
          aria-pressed={settingsOpen}
          aria-label="Réglages"
        >
          <SettingsIcon size={14} />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn-close"
          onClick={onClose}
          title="Fermer (Échap)"
          aria-label="Fermer"
        >
          <CloseIcon size={14} />
        </button>
      </div>
    </header>
  );
}
