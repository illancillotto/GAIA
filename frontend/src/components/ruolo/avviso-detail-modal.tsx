"use client";

import Link from "next/link";
import { useEffect } from "react";

type AvvisoDetailModalProps = {
  avvisoId: string;
  subtitle: string;
  onClose: () => void;
};

/** Notice detail (`/ruolo/avvisi/<id>`) in a modal, with a link to the full page. */
export function AvvisoDetailModal({ avvisoId, subtitle, onClose }: AvvisoDetailModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const href = `/ruolo/avvisi/${avvisoId}`;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6">
      <div aria-modal="true" role="dialog" aria-label="Dettaglio avviso" className="flex h-full max-h-[94vh] w-full max-w-[1500px] flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div className="min-w-0">
            <p className="section-title">Dettaglio avviso</p>
            <p className="mt-1 truncate text-sm text-gray-500">{subtitle}</p>
          </div>
          <div className="flex items-center gap-3">
            <Link className="btn-secondary" href={href} target="_blank">Apri pagina</Link>
            <button className="btn-secondary" type="button" onClick={onClose}>Chiudi</button>
          </div>
        </div>
        <div className="flex-1 overflow-hidden p-4">
          <iframe src={`${href}?embedded=1`} title={`Dettaglio avviso ${subtitle}`} className="h-full w-full rounded-xl border border-gray-200 bg-white" />
        </div>
      </div>
    </div>
  );
}
