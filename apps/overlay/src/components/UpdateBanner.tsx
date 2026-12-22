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
            Téléchargement <strong className="mono">v{version}</strong> ({updateState.progressPct}
            %)
          </>
        ) : isInstalling ? (
          <>
            Installation de <strong className="mono">v{version}</strong>…
          </>
        ) : (
          <>
            Mise à jour <strong className="mono">v{version}</strong> disponible
          </>
        )}
      </span>
      <div className="update-banner-actions">
        {updateState.canInstallInApp || isDownloading || isInstalling ? (
          <button
            type="button"
            className="update-banner-dl-btn"
            onClick={onOpenUpdateSettings}
            title="Ouvrir la section Mise à jour dans Réglages"
          >
            {isDownloading || isInstalling ? 'Suivre' : 'Mettre à jour'}
          </button>
        ) : manualUrl ? (
          <button
            type="button"
            className="update-banner-dl-btn"
            onClick={() => onDownloadManual(manualUrl)}
            title={`Télécharger l'installeur v${version} dans le navigateur`}
          >
            Télécharger
          </button>
        ) : null}
        {showNotesLink && notesUrl && !isDownloading && !isInstalling && (
          <button
            type="button"
            className="update-banner-notes-btn"
            onClick={() => onOpenNotes(notesUrl)}
            title="Voir les notes de version sur GitHub"
          >
            Notes
          </button>
        )}
        {!isDownloading && !isInstalling && (
          <button
            type="button"
            className="icon-btn update-banner-close-btn"
            onClick={onDismiss}
            title="Plus tard"
            aria-label="Plus tard — masquer ce bandeau de mise à jour"
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>
    </div>
  );
}
