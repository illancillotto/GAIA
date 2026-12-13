import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { CloseIcon } from "@/components/ui/icons";

/** Porta il focus nel pannello, lo trattiene finché è aperto e lo restituisce alla chiusura. */
function useDrawerFocus() {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = panelRef.current as HTMLDivElement;
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    const keepFocus = (event: FocusEvent) => {
      if (!panel.contains(event.target as Node)) panel.focus();
    };
    document.body.style.overflow = "hidden";
    panel.focus();
    document.addEventListener("focusin", keepFocus);
    return () => {
      document.removeEventListener("focusin", keepFocus);
      document.body.style.overflow = overflow;
      previous.focus();
    };
  }, []);
  return panelRef;
}

type DrawerProps = {
  label: string;
  heading: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
  onClose: () => void;
};

/** Pannello laterale che chiede conferma prima di scartare modifiche non salvate. */
export function UserDrawer({ label, heading, children, footer, dirty = false, onClose }: DrawerProps) {
  const [confirming, setConfirming] = useState(false);
  const panelRef = useDrawerFocus();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") requestClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  function requestClose() {
    if (dirty) setConfirming(true);
    else onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-[130] flex justify-end bg-gray-900/30">
      <button aria-label="Chiudi scheda" className="absolute inset-0 cursor-default" tabIndex={-1} type="button" onClick={requestClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl outline-none"
      >
        <div className="flex items-start gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0 flex-1">{heading}</div>
          <button aria-label="Chiudi" className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-50 hover:text-gray-700" type="button" onClick={requestClose}>
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer ? (
          <div className="border-t border-gray-100 bg-white px-5 py-4">
            {confirming && dirty ? (
              <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
                <p className="text-sm font-medium text-amber-700">Hai modifiche non salvate.</p>
                <div className="flex gap-2">
                  <button className="btn-secondary" type="button" onClick={onClose}>Esci senza salvare</button>
                  <button className="btn-primary" type="button" onClick={() => setConfirming(false)}>Continua a modificare</button>
                </div>
              </div>
            ) : footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
