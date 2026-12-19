import { CloseIcon } from './Icons.js';

interface UpdateBannerProps {
  version: string;
  downloadUrl?: string | undefined;
  releaseUrl: string;
  onDownload: (url: string) => void;
  onOpenNotes: (url: string) => void;
  onDismiss: () => void;
}

export function UpdateBanner({
  version,
  downloadUrl,
  releaseUrl,
  onDownload,
  onOpenNotes,
  onDismiss,
}: UpdateBannerProps) {
  const primaryUrl = downloadUrl ?? releaseUrl;
  const showNotesLink = Boolean(downloadUrl && downloadUrl !== releaseUrl);

  return (
    <div className="update-banner" role="status" aria-live="polite">
      <span className="update-banner-text">
        Mise à jour <strong className="mono">v{version}</strong> disponible
      </span>
      <div className="update-banner-actions">
        <button
          type="button"
          className="update-banner-dl-btn"
          onClick={() => onDownload(primaryUrl)}
          title={
            downloadUrl
              ? `Télécharger l'installeur v${version} dans votre navigateur`
              : `Ouvrir la page de téléchargement v${version}`
          }
        >
          Télécharger
        </button>
        {showNotesLink && (
          <button
            type="button"
            className="update-banner-notes-btn"
            onClick={() => onOpenNotes(releaseUrl)}
            title="Voir les notes de version sur GitHub"
          >
            Notes
          </button>
        )}
        <button
          type="button"
          className="icon-btn update-banner-close-btn"
          onClick={onDismiss}
          title="Plus tard"
          aria-label="Plus tard — masquer ce bandeau de mise à jour"
        >
          <CloseIcon size={12} />
        </button>
      </div>
    </div>
  );
}
