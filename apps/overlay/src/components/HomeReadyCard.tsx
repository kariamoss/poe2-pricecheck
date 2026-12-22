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
  const rawPriceKey = priceHotkey || 'Alt+E';
  const formattedPriceKey = formatHotkeyLabel(rawPriceKey);
  const formattedExchangeKey = formatHotkeyLabel(exchangeHotkey || 'Alt+C');
  const liveParts = getLiveOrderbookShortcutParts(rawPriceKey);

  return (
    <section className="home-ready-card" aria-label="Mode d'emploi rapide">
      <div className="home-ready-intro">
        <span className="home-ready-lead">Raccourcis globaux en jeu</span>
      </div>

      <ul className="home-ready-list">
        <li className="home-ready-item">
          <div className="home-ready-keys">
            <kbd>{formattedPriceKey}</kbd>
          </div>
          <div className="home-ready-desc">
            En survolant un objet ou un stack en jeu -&gt; estimation instantanée (Équipement,
            Currencies, Fragments).
          </div>
        </li>

        <li className="home-ready-item">
          <div className="home-ready-keys">
            <kbd>{liveParts.hasAlt ? 'Alt (maint.)' : 'Alt'}</kbd>
            <span className="home-ready-plus">+</span>
            <kbd>{liveParts.remainderLabel}</kbd>
          </div>
          <div className="home-ready-desc">
            Maintenir <kbd className="kbd-inline">Alt</kbd> sur <strong>Market Ratio</strong> chez
            Alva/Ange puis <kbd className="kbd-inline">{liveParts.remainderLabel}</kbd> -&gt;{' '}
            <strong>Offres Live</strong> (savoir s&apos;il vaut mieux acheter direct ou placer une
            offre).
          </div>
        </li>

        <li className="home-ready-item">
          <div className="home-ready-keys">
            <kbd>{formattedExchangeKey}</kbd>
          </div>
          <div className="home-ready-desc">
            Ouvre le panneau <strong>Currency Exchange</strong> (Échanges en 2 étapes, Marché,
            Achat / Vente).
          </div>
        </li>

        <li className="home-ready-item home-ready-item-subtle">
          <div className="home-ready-keys">
            <span className="home-context-pill">En jeu</span>
          </div>
          <div className="home-ready-desc">
            Détection auto au <strong>Puits des Âmes</strong> et sur les faveurs{' '}
            <strong>Ritual</strong> avec <kbd className="kbd-inline">{formattedPriceKey}</kbd>, et{' '}
            <strong>Recombinateur</strong> dans l&apos;en-tête dès 2 objets compatibles scannés.
          </div>
        </li>
      </ul>

      <div className="poe-divider" />

      <div
        className={`home-status-row ${poe2Running ? 'home-status-active' : 'home-status-waiting'}`}
        role="status"
      >
        <span className="home-status-dot" aria-hidden="true" />
        <span>
          {poe2Running
            ? 'Path of Exile 2 détecté — raccourcis actifs'
            : 'En attente de Path of Exile 2'}
        </span>
      </div>

      <div className="home-ready-actions">
        <button
          type="button"
          className="primary-btn home-action-btn"
          onClick={onOpenExchange}
        >
          <BalanceIcon size={13} />
          <span>Ouvrir Currency Exchange</span>
        </button>
        <button
          type="button"
          className="mini-btn home-action-btn home-action-secondary"
          onClick={onOpenSettings}
        >
          <SettingsIcon size={13} />
          <span>Paramètres</span>
        </button>
      </div>
    </section>
  );
}
