import type { AffixBalanceSummary, ItemRarity, ParsedItem } from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import {
  BalanceIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  HelpCircleIcon,
  PinIcon,
  RecombinatorIcon,
  SettingsIcon,
  StashIcon,
} from './Icons.js';

interface HeaderBarProps {
  item: ParsedItem | undefined;
  affixBalance?: AffixBalanceSummary | null | undefined;
  showDetailedAffixBar?: boolean | undefined;
  isPinned: boolean;
  settingsOpen: boolean;
  recentsOpen?: boolean;
  exchangeOpen?: boolean;
  exchangeTabLabel?: string | undefined;
  exchangeBackLabel?: string | undefined;
  stashOpen?: boolean;
  stashBackLabel?: string | undefined;
  stashHotkey?: string | undefined;
  orderbookOpen?: boolean;
  orderbookSubtitle?: string | undefined;
  runeshapeOpen?: boolean;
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
  onSelectRecents?: () => void;
  onSelectShortcuts?: () => void;
  onToggleExchange?: () => void;
  onBackFromExchange?: () => void;
  onToggleStash?: () => void;
  onBackFromStash?: () => void;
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
    badges.push({ key: 'doubleCorrupted', label: '2x Corrupted', tone: 'danger' });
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
  recentsOpen = false,
  exchangeOpen = false,
  exchangeTabLabel,
  exchangeBackLabel,
  stashOpen = false,
  stashBackLabel,
  stashHotkey = 'Alt+W',
  orderbookOpen = false,
  orderbookSubtitle,
  runeshapeOpen = false,
  isHomeMode = false,
  appVersion: _appVersion,
  recombinatorOpen,
  recombinatorTarget,
  historyCount,
  historyIndex,
  prevItemName,
  nextItemName,
  onHistoryPrev,
  onHistoryNext,
  onSelectRecents,
  onSelectShortcuts,
  onToggleExchange,
  onBackFromExchange,
  onToggleStash,
  onBackFromStash,
  onToggleRecombinator,
  onTogglePin,
  onToggleSettings,
  onClose,
}: HeaderBarProps) {
  const { t } = useI18n();
  const isExchangeMode = exchangeOpen || orderbookOpen || stashOpen || runeshapeOpen;
  const isNeutralHeader = isExchangeMode || isHomeMode || recentsOpen;
  const primaryTitle = runeshapeOpen
    ? t('runeshape.title')
    : orderbookOpen
      ? t('header.liveOffersTitle')
      : stashOpen
        ? t('header.stashTitle')
        : exchangeOpen
          ? t('header.exchangeTitle')
          : recentsOpen
            ? t('header.recentsTitle').toUpperCase()
            : isHomeMode
              ? t('header.appTitle')
              : item
                ? item.name || item.typeLine
                : t('header.appTitle');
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
      subtitleParts.push(t('header.stackLabel', { count: item.stackSize.current }));
    }
  }

  const badges = !isNeutralHeader && item ? getActiveStateBadges(item) : [];
  const showAffixPill = !isNeutralHeader && Boolean(affixBalance && !showDetailedAffixBar);
  const affixPillTooltip = affixBalance
    ? t('header.affixPillTooltip', {
        pScore: affixBalance.prefixes.totalScore.toFixed(1),
        pUsed: affixBalance.prefixes.used,
        pMax: affixBalance.prefixes.max,
        sScore: affixBalance.suffixes.totalScore.toFixed(1),
        sUsed: affixBalance.suffixes.used,
        sMax: affixBalance.suffixes.max,
        note: affixBalance.craftNote,
      })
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
              runeshapeOpen
                ? t('runeshape.title')
                : orderbookOpen
                  ? t('header.liveOffersTooltip')
                : stashOpen
                  ? t('header.stashTitle')
                  : exchangeOpen
                    ? t('header.exchangeTooltip')
                    : recentsOpen
                      ? t('header.recentsTitle')
                      : isHomeMode
                        ? t('header.appTooltip')
                        : item?.name
                          ? `${item.name} — ${item.typeLine}`
                          : primaryTitle
            }
            data-tauri-drag-region
          >
            {primaryTitle}
          </h1>
        </div>
        {(isHomeMode || recentsOpen || runeshapeOpen) && !exchangeOpen && !orderbookOpen && !stashOpen ? null : orderbookOpen ? (
          <div className="header-sub-row" data-tauri-drag-region>
            <span className="item-subtitle-text" data-tauri-drag-region>
              {orderbookSubtitle ?? 'Currency Exchange'}
            </span>
          </div>
        ) : stashOpen ? (
          <div className="header-sub-row" data-tauri-drag-region>
            {stashBackLabel && onBackFromStash ? (
              <button
                type="button"
                className="header-back-btn"
                onClick={onBackFromStash}
                title={t('header.backTo', { label: stashBackLabel })}
              >
                <ChevronLeftIcon size={11} />
                <span>{t('header.backTo', { label: stashBackLabel })}</span>
              </button>
            ) : (
              <span className="item-subtitle-text" data-tauri-drag-region>
                {t('header.stashSubtitle', { hotkey: stashHotkey })}
              </span>
            )}
          </div>
        ) : exchangeOpen ? (
          <div className="header-sub-row" data-tauri-drag-region>
            {exchangeBackLabel && onBackFromExchange ? (
              <button
                type="button"
                className="header-back-btn"
                onClick={onBackFromExchange}
                title={t('header.backTo', { label: exchangeBackLabel })}
              >
                <ChevronLeftIcon size={11} />
                <span>{t('header.backTo', { label: exchangeBackLabel })}</span>
              </button>
            ) : (
              <span className="item-subtitle-text" data-tauri-drag-region>
                {exchangeTabLabel ?? t('header.exchangeSubtitleDefault')}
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
          <div className="history-pager" role="group" aria-label={t('header.historyLabel')}>
            <button
              type="button"
              className="icon-btn history-nav-btn"
              disabled={historyIndex <= 0}
              onClick={onHistoryPrev}
              title={
                prevItemName
                  ? t('header.historyPrev', { name: prevItemName })
                  : t('header.historyPrevNone')
              }
              aria-label={
                prevItemName
                  ? t('header.historyPrev', { name: prevItemName })
                  : t('header.historyPrevNone')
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
                  ? t('header.historyNext', { name: nextItemName })
                  : t('header.historyNextNone')
              }
              aria-label={
                nextItemName
                  ? t('header.historyNext', { name: nextItemName })
                  : t('header.historyNextNone')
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
                ? t('header.recombTitleMulti', {
                    name: recombinatorTarget.displayName,
                    extra: recombinatorTarget.partnerCount - 1,
                  })
                : t('header.recombTitleSingle', { name: recombinatorTarget.displayName })
            }
            aria-pressed={recombinatorOpen}
            aria-label={t('header.recombAria')}
          >
            <RecombinatorIcon size={14} />
          </button>
        )}
        {onSelectRecents && (
          <button
            type="button"
            className={`icon-btn icon-btn-tab ${recentsOpen && !settingsOpen ? 'icon-btn-active icon-btn-tab-active' : ''}`}
            onClick={onSelectRecents}
            title={t('header.recentsTitle')}
            aria-pressed={recentsOpen && !settingsOpen}
            aria-label={t('header.recentsAria')}
          >
            <ClockIcon size={14} />
          </button>
        )}
        {onToggleStash && (
          <button
            type="button"
            className={`icon-btn icon-btn-tab ${stashOpen && !settingsOpen ? 'icon-btn-active icon-btn-tab-active' : ''}`}
            onClick={onToggleStash}
            title={t('header.stashTooltip', { hotkey: stashHotkey })}
            aria-pressed={stashOpen && !settingsOpen}
            aria-label={t('header.stashAria')}
          >
            <StashIcon size={14} />
          </button>
        )}
        {onToggleExchange && (
          <button
            type="button"
            className={`icon-btn icon-btn-tab ${exchangeOpen && !settingsOpen ? 'icon-btn-active icon-btn-tab-active' : ''}`}
            onClick={onToggleExchange}
            title="Currency Exchange (Alt+C)"
            aria-pressed={exchangeOpen && !settingsOpen}
            aria-label={t('header.exchangeAria')}
          >
            <BalanceIcon size={14} />
          </button>
        )}
        <span className="header-actions-sep" aria-hidden="true" />
        <button
          type="button"
          className={`icon-btn ${isPinned ? 'icon-btn-active' : ''}`}
          onClick={onTogglePin}
          title={isPinned ? t('header.pinOn') : t('header.pinOff')}
          aria-pressed={isPinned}
          aria-label={t('header.pinAria')}
        >
          <PinIcon size={14} />
        </button>
        {onSelectShortcuts && (
          <button
            type="button"
            className={`icon-btn icon-btn-tab ${isHomeMode && !settingsOpen ? 'icon-btn-active icon-btn-tab-active' : ''}`}
            onClick={onSelectShortcuts}
            title={t('header.shortcutsTitle')}
            aria-pressed={isHomeMode && !settingsOpen}
            aria-label={t('header.shortcutsAria')}
          >
            <HelpCircleIcon size={14} />
          </button>
        )}
        <button
          type="button"
          className={`icon-btn icon-btn-tab ${settingsOpen ? 'icon-btn-active icon-btn-tab-active' : ''}`}
          onClick={onToggleSettings}
          title={t('header.settingsTitle')}
          aria-pressed={settingsOpen}
          aria-label={t('header.settingsTitle')}
        >
          <SettingsIcon size={14} />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn-close"
          onClick={onClose}
          title={t('common.closeEsc')}
          aria-label={t('common.close')}
        >
          <CloseIcon size={14} />
        </button>
      </div>
    </header>
  );
}
