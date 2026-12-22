import { useI18n } from '../i18n/index.js';
import type { UpdateState } from '../update-service.js';
import { CloseIcon } from './Icons.js';

interface UpdateBannerProps {
  updateState: UpdateState;
  onOpenUpdateSettings: () => void;
  onDownloadManual: (url: string) => void;
  onOpenNotes: (url: string) => void;
  onDismiss: () => void;
}

export function UpdateBanner({
  updateState,
  onOpenUpdateSettings,
  onDownloadManual,
  onOpenNotes,
  onDismiss,
}: UpdateBannerProps) {
  const { t } = useI18n();
  const version = updateState.latestVersion;
  if (!version) {
    return null;
  }

  const isDownloading = updateState.status === 'downloading';
  const isInstalling = updateState.status === 'installing';
  const manualUrl = updateState.downloadUrl ?? updateState.releaseUrl;
  const notesUrl = updateState.releaseUrl;
  const showNotesLink = Boolean(notesUrl && notesUrl !== manualUrl);

  return (
    <div className="update-banner" role="status" aria-live="polite">
      <span className="update-banner-text">
        {isDownloading ? (
          <>
            {t('update.downloading')} <strong className="mono">v{version}</strong> (
            {updateState.progressPct}%)
          </>
        ) : isInstalling ? (
          <>
            {t('update.installing')} <strong className="mono">v{version}</strong>...
          </>
        ) : (
          <>{t('update.available', { version: `v${version}` })}</>
        )}
      </span>
      <div className="update-banner-actions">
        {updateState.canInstallInApp || isDownloading || isInstalling ? (
          <button
            type="button"
            className="update-banner-dl-btn"
            onClick={onOpenUpdateSettings}
            title={t('footer.updateBadgeTitle')}
          >
            {isDownloading || isInstalling ? t('update.followBtn') : t('update.updateBtn')}
          </button>
        ) : manualUrl ? (
          <button
            type="button"
            className="update-banner-dl-btn"
            onClick={() => onDownloadManual(manualUrl)}
            title={t('update.manualTitle', { version: `v${version}` })}
          >
            {t('update.downloadBtn')}
          </button>
        ) : null}
        {showNotesLink && notesUrl && !isDownloading && !isInstalling && (
          <button
            type="button"
            className="update-banner-notes-btn"
            onClick={() => onOpenNotes(notesUrl)}
            title={t('update.notesTitle')}
          >
            {t('update.notesBtn')}
          </button>
        )}
        {!isDownloading && !isInstalling && (
          <button
            type="button"
            className="icon-btn update-banner-close-btn"
            onClick={onDismiss}
            title={t('update.laterTitle')}
            aria-label={t('update.laterAria')}
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>
    </div>
  );
}
