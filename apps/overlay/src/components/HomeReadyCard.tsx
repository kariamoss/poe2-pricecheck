import { useI18n } from '../i18n/index.js';
import { BalanceIcon, SettingsIcon } from './Icons.js';

interface HomeReadyCardProps {
  poe2Running: boolean;
  priceHotkey: string;
  exchangeHotkey: string;
  onOpenExchange: () => void;
  onOpenSettings: () => void;
}

function formatHotkeyLabel(raw: string): string {
  return raw
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' + ');
}

function getLiveOrderbookShortcutParts(rawPriceHotkey: string): {
  hasAlt: boolean;
  remainderLabel: string;
} {
  const parts = rawPriceHotkey
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);
  const nonAlt = parts.filter((part) => part.toLowerCase() !== 'alt');
  const hasAlt = nonAlt.length < parts.length;
  return {
    hasAlt,
    remainderLabel: (nonAlt.length > 0 ? nonAlt : parts).join(' + '),
  };
}

export function HomeReadyCard({
  poe2Running,
  priceHotkey,
  exchangeHotkey,
  onOpenExchange,
  onOpenSettings,
}: HomeReadyCardProps) {
  const { t } = useI18n();
  const rawPriceKey = priceHotkey || 'Alt+E';
  const formattedPriceKey = formatHotkeyLabel(rawPriceKey);
  const formattedExchangeKey = formatHotkeyLabel(exchangeHotkey || 'Alt+C');
  const liveParts = getLiveOrderbookShortcutParts(rawPriceKey);

  return (
    <section className="home-ready-card" aria-label={t('home.ariaLabel')}>
      <div className="home-ready-intro">
        <span className="home-ready-lead">{t('home.lead')}</span>
      </div>

      <ul className="home-ready-list">
        <li className="home-ready-item">
          <div className="home-ready-keys">
            <kbd>{formattedPriceKey}</kbd>
          </div>
          <div className="home-ready-desc">{t('home.priceDesc')}</div>
        </li>

        <li className="home-ready-item">
          <div className="home-ready-keys">
            <kbd>{liveParts.hasAlt ? t('home.altHold') : 'Alt'}</kbd>
            <span className="home-ready-plus">+</span>
            <kbd>{liveParts.remainderLabel}</kbd>
          </div>
          <div className="home-ready-desc">
            {t('home.liveDescBefore')}
            <kbd className="kbd-inline">Alt</kbd>
            {t('home.liveDescMid1')}
            <strong>Market Ratio</strong>
            {t('home.liveDescMid2')}
            <kbd className="kbd-inline">{liveParts.remainderLabel}</kbd> -&gt;{' '}
            <strong>{t('home.liveOffersStrong')}</strong>
            {t('home.liveDescAfter')}
          </div>
        </li>

        <li className="home-ready-item">
          <div className="home-ready-keys">
            <kbd>{formattedExchangeKey}</kbd>
          </div>
          <div className="home-ready-desc">
            {t('home.exchangeDescBefore')}
            <strong>Currency Exchange</strong>
            {t('home.exchangeDescAfter')}
          </div>
        </li>

        <li className="home-ready-item home-ready-item-subtle">
          <div className="home-ready-keys">
            <span className="home-context-pill">{t('home.ingamePill')}</span>
          </div>
          <div className="home-ready-desc">
            {t('home.ingameDescBefore')}
            <strong>{t('home.ingameWell')}</strong>
            {t('home.ingameDescMid1')}
            <strong>{t('home.ingameRitual')}</strong>
            {t('home.ingameDescMid2')}
            <kbd className="kbd-inline">{formattedPriceKey}</kbd>
            {t('home.ingameDescMid3')}
            <strong>{t('home.ingameRecomb')}</strong>
            {t('home.ingameDescAfter')}
          </div>
        </li>
      </ul>

      <div className="poe-divider" />

      <div
        className={`home-status-row ${poe2Running ? 'home-status-active' : 'home-status-waiting'}`}
        role="status"
      >
        <span className="home-status-dot" aria-hidden="true" />
        <span>{poe2Running ? t('home.poe2Detected') : t('home.poe2Waiting')}</span>
      </div>

      <div className="home-ready-actions">
        <button
          type="button"
          className="primary-btn home-action-btn"
          onClick={onOpenExchange}
        >
          <BalanceIcon size={13} />
          <span>{t('home.openExchange')}</span>
        </button>
        <button
          type="button"
          className="mini-btn home-action-btn home-action-secondary"
          onClick={onOpenSettings}
        >
          <SettingsIcon size={13} />
          <span>{t('home.openSettings')}</span>
        </button>
      </div>
    </section>
  );
}
