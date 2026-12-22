import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import {
  copyTextToClipboard,
  emitInspectorClosed,
  emitInspectorHover,
  hideInspectorWindow,
  showInspectorWindow,
  type InspectorUpdatePayload,
} from './adapters/tauri-win32.js';
import { ListingInspector } from './components/ListingInspector.js';
import { I18nProvider } from './i18n/index.js';

const BASE_INSPECTOR_WIDTH = 442;

function measurePartHeight(el: HTMLElement | null): number {
  if (!el) return 0;
  return Math.max(el.offsetHeight, el.getBoundingClientRect().height);
}

/**
 * Computes the true unconstrained natural height of the inspector card in CSS logical pixels
 * by summing fixed section heights (header, diff bar, cartouche, footer), borders/paddings,
 * and the unconstrained `.inspector-body-content` height (fallback `body.scrollHeight`).
 */
export function measureInspectorNaturalHeight(shellEl: HTMLElement): number {
  const panelEl = shellEl.querySelector('.inspector-panel') as HTMLElement | null;
  if (!panelEl) {
    return Math.ceil(shellEl.scrollHeight);
  }

  const shellCs = getComputedStyle(shellEl);
  const panelCs = getComputedStyle(panelEl);
  const shellPadY =
    (Number.parseFloat(shellCs.paddingTop) || 0) +
    (Number.parseFloat(shellCs.paddingBottom) || 0);
  const panelBorderY =
    (Number.parseFloat(panelCs.borderTopWidth) || 0) +
    (Number.parseFloat(panelCs.borderBottomWidth) || 0);
  const panelPadY =
    (Number.parseFloat(panelCs.paddingTop) || 0) +
    (Number.parseFloat(panelCs.paddingBottom) || 0);

  const headerH = measurePartHeight(panelEl.querySelector('.inspector-header'));
  const diffH = measurePartHeight(panelEl.querySelector('.inspector-diff-bar'));
  const cartoucheH = measurePartHeight(panelEl.querySelector('.inspector-cartouche'));
  const footerH = measurePartHeight(panelEl.querySelector('.inspector-meta-footer'));

  const bodyEl = panelEl.querySelector('.inspector-body') as HTMLElement | null;
  const bodyContentEl = panelEl.querySelector('.inspector-body-content') as HTMLElement | null;
  let bodyH = 0;
  if (bodyEl) {
    const bodyCs = getComputedStyle(bodyEl);
    const bodyPadY =
      (Number.parseFloat(bodyCs.paddingTop) || 0) +
      (Number.parseFloat(bodyCs.paddingBottom) || 0);
    if (bodyContentEl) {
      const contentH = Math.max(
        bodyContentEl.scrollHeight,
        bodyContentEl.offsetHeight,
        bodyContentEl.getBoundingClientRect().height,
      );
      bodyH = bodyPadY + contentH;
    } else {
      bodyH = bodyEl.scrollHeight;
    }
  }

  // +2px guard prevents sub-pixel rounding from triggering a 1px scrollbar when unconstrained
  return Math.ceil(
    shellPadY + panelBorderY + panelPadY + headerH + diffH + cartoucheH + bodyH + footerH + 2,
  );
}

export function InspectorWindowApp() {
  const [payload, setPayload] = useState<InspectorUpdatePayload | null>(null);
  const [index, setIndex] = useState(0);
  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('inspector-window-root');
    return () => {
      document.documentElement.classList.remove('inspector-window-root');
    };
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    const bind = async () => {
      try {
        unlisten = await listen<InspectorUpdatePayload>('inspector:update', (event) => {
          if (!active) return;
          setPayload(event.payload);
          setIndex(event.payload.index ?? 0);
        });
      } catch {
        // Ignore outside Tauri runtime
      }
    };

    void bind();
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  const handleClose = useCallback(() => {
    void hideInspectorWindow();
    void emitInspectorClosed();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      } else if (payload && payload.group.entries.length > 1) {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          setIndex((i) => Math.max(0, i - 1));
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          setIndex((i) => Math.min(payload.group.entries.length - 1, i + 1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, payload]);

  // Apply scale/font synchronously before rAF and measure true natural height on every payload/index change
  useLayoutEffect(() => {
    if (!payload) return;
    document.documentElement.style.setProperty('--ui-scale', String(payload.uiScale));
    document.documentElement.setAttribute('data-font-style', payload.fontStyle);

    const rafId = requestAnimationFrame(() => {
      const el = shellRef.current;
      if (!el) return;
      const bodyEl = el.querySelector('.inspector-body') as HTMLElement | null;
      if (bodyEl && bodyEl.scrollTop !== 0) {
        bodyEl.scrollTop = 0;
      }
      const naturalHeightLogical = measureInspectorNaturalHeight(el);
      const widthLogical = Math.round(BASE_INSPECTOR_WIDTH * payload.uiScale);
      const modsEl = el.querySelector('.inspector-mods-list') as HTMLElement | null;
      const inspectorModsTopLogical = modsEl
        ? Math.round(modsEl.getBoundingClientRect().top)
        : 0;
      const desiredOffsetYLogical =
        payload.mainModsTopLogical !== undefined
          ? payload.mainModsTopLogical - inspectorModsTopLogical
          : 0;
      void showInspectorWindow(
        naturalHeightLogical,
        payload.anchorYOffset,
        widthLogical,
        desiredOffsetYLogical,
      );
    });
    return () => cancelAnimationFrame(rafId);
  }, [payload, index]);

  if (!payload) {
    return null;
  }

  const currentEntry = payload.group.entries[index] ?? payload.group.entries[0];
  const currentModComparison = currentEntry
    ? payload.modComparisons?.[currentEntry.listing.id]
    : undefined;

  return (
    <div
      className="inspector-window-shell"
      ref={shellRef}
      onMouseEnter={() => {
        void emitInspectorHover(true);
      }}
      onMouseLeave={() => {
        void emitInspectorHover(false);
      }}
    >
      <I18nProvider languageSetting={payload.locale ?? 'auto'}>
        <ListingInspector
          group={payload.group}
          index={index}
          {...(payload.currentItem ? { currentItem: payload.currentItem } : {})}
          {...(payload.currentRanking ? { currentRanking: payload.currentRanking } : {})}
          {...(currentModComparison ? { modComparison: currentModComparison } : {})}
          {...(payload.staticData ? { staticData: payload.staticData } : {})}
          standaloneWindow
          onChangeIndex={setIndex}
          onCopyPrice={(note) => {
            void copyTextToClipboard(note);
          }}
          onClose={handleClose}
        />
      </I18nProvider>
    </div>
  );
}
