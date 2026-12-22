import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.js';

interface OnboardingCardProps {
  appVersion: string;
  initialAutostartEnabled: boolean;
  onComplete: (enableAutostart: boolean) => void;
}

export function OnboardingCard({
  appVersion,
  initialAutostartEnabled,
  onComplete,
}: OnboardingCardProps) {
  const { t } = useI18n();
  const [enableAutostart, setEnableAutostart] = useState(initialAutostartEnabled);

  useEffect(() => {
    setEnableAutostart(initialAutostartEnabled);
  }, [initialAutostartEnabled]);

  return (
    <section className="onboarding-card" aria-label={t('onboarding.ariaLabel')}>
      <div className="onboarding-top">
        <div className="onboarding-heading">
          <span className="onboarding-title">PoE2 Pricecheck</span>
          <span className="onboarding-version mono">v{appVersion}</span>
        </div>
        <p className="onboarding-subtitle">{t('onboarding.subtitle')}</p>
      </div>

      <div className="poe-divider" />

      <ol className="onboarding-list">
        <li className="onboarding-item">
          <span className="onboarding-num mono">1</span>
          <div className="onboarding-text">
            <strong>{t('onboarding.step1Label')}</strong> {t('onboarding.step1BodyBefore')}
            <span className="onboarding-highlight">Windowed Fullscreen</span>
            {t('onboarding.step1BodyAfter')}
          </div>
        </li>
        <li className="onboarding-item">
          <span className="onboarding-num mono">2</span>
          <div className="onboarding-text">
            <strong>{t('onboarding.step2Label')}</strong> {t('onboarding.step2BodyBefore')}
            <span className="onboarding-highlight">English</span>
            {t('onboarding.step2BodyAfter')}
          </div>
        </li>
        <li className="onboarding-item">
          <span className="onboarding-num mono">3</span>
          <div className="onboarding-text">
            <strong>{t('onboarding.step3Label')}</strong> {t('onboarding.step3BodyBefore')}
            <kbd>Alt + E</kbd>
            {t('onboarding.step3BodyAfter')}
          </div>
        </li>
      </ol>

      <label className="onboarding-autostart-row" htmlFor="onboarding-autostart">
        <input
          id="onboarding-autostart"
          type="checkbox"
          checked={enableAutostart}
          onChange={(e) => setEnableAutostart(e.target.checked)}
        />
        <span>{t('onboarding.autostart')}</span>
      </label>

      <div className="onboarding-actions">
        <button
          type="button"
          className="primary-btn onboarding-cta"
          onClick={() => onComplete(enableAutostart)}
        >
          {t('onboarding.cta')}
        </button>
      </div>
    </section>
  );
}
