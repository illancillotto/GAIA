"use client";

import type { CatUtenzaIrrigua } from "@/types/catasto";
import { getUtenzaSubjectLabel, normalizeIdentifier } from "@/app/catasto/particelle/[id]/particella-detail-helpers";

function UtenzaSubjectBlock({
  utenza,
  busy,
  onOpenSubject,
}: {
  utenza: CatUtenzaIrrigua;
  busy: boolean;
  onOpenSubject: () => void;
}) {
  const label = getUtenzaSubjectLabel(utenza);
  const canOpenSubject = Boolean(utenza.subject_id || utenza.codice_fiscale);
  const fiscalCode = utenza.codice_fiscale ?? "—";
  const blockClass =
    "w-full max-w-[280px] rounded-xl border border-[#D9E8DF] bg-[#F5FAF7] px-3 py-2 text-left transition hover:border-[#B7D2C1] hover:bg-[#EEF6F1] disabled:cursor-wait disabled:opacity-70";
  return canOpenSubject ? (
    <button type="button" className={blockClass} disabled={busy} onClick={onOpenSubject}>
      <span className="block text-sm font-semibold tracking-[0.01em] text-[#1D4E35]">
        {busy ? "Apertura…" : fiscalCode}
      </span>
      <span className="mt-1 block text-xs font-medium text-gray-600">{label ?? "Apri dettaglio soggetto"}</span>
    </button>
  ) : (
    <div className="max-w-[280px] rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-left">
      <div className="text-sm font-semibold tracking-[0.01em] text-gray-800">{fiscalCode}</div>
      <div className="mt-1 text-xs font-medium text-gray-500">{label ?? "Nessun soggetto collegato"}</div>
    </div>
  );
}

export function UtenzaAnnualeRow({
  utenza,
  partita,
  subjectBusy,
  copied,
  capacitasLinkBusy,
  onOpenSubject,
  onCopyIdentifier,
  onOpenCertificato,
}: {
  utenza: CatUtenzaIrrigua;
  partita: string | null;
  subjectBusy: boolean;
  copied: boolean;
  capacitasLinkBusy: boolean;
  onOpenSubject: (utenza: CatUtenzaIrrigua) => Promise<void>;
  onCopyIdentifier: (utenza: CatUtenzaIrrigua) => Promise<void>;
  onOpenCertificato: (utenza: CatUtenzaIrrigua) => Promise<void>;
}) {
  const canCopyIdentifier = Boolean(normalizeIdentifier(utenza.codice_fiscale));
  return (
    <tr className="rounded-lg bg-white align-top">
      <td className="py-2 pr-4 text-sm text-gray-700">{utenza.anno_campagna ?? "—"}</td>
      <td className="py-2 pr-4 text-sm text-gray-700">
        <div className="space-y-0.5">
          <div>{utenza.cco ?? "—"}</div>
          <div className="text-xs text-gray-500">{partita ? `Partita ${partita}` : "Partita n/d"}</div>
        </div>
      </td>
      <td className="py-2 pr-4">
        <div className="flex max-w-[320px] items-start gap-2">
          <UtenzaSubjectBlock
            utenza={utenza}
            busy={subjectBusy}
            onOpenSubject={() => void onOpenSubject(utenza)}
          />
          {canCopyIdentifier ? (
            <button
              type="button"
              className="mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D9E8DF] bg-white text-[#1D4E35] transition hover:border-[#B7D2C1] hover:bg-[#EEF6F1]"
              aria-label={`Copia codice fiscale ${utenza.codice_fiscale}`}
              title={copied ? "Copiato" : "Copia CF"}
              onClick={() => void onCopyIdentifier(utenza)}
            >
              {copied ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                  <path fillRule="evenodd" d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.25 7.312a1 1 0 0 1-1.42-.005L3.29 9.17a1 1 0 1 1 1.42-1.408l4.04 4.077 6.54-6.544a1 1 0 0 1 1.414-.006Z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                  <path d="M6 2.75A1.75 1.75 0 0 0 4.25 4.5v8c0 .966.784 1.75 1.75 1.75h6A1.75 1.75 0 0 0 13.75 12.5v-8A1.75 1.75 0 0 0 12 2.75H6Z" />
                  <path d="M8 15.25a.75.75 0 0 1 0-1.5h4A3.25 3.25 0 0 0 15.25 10.5v-4a.75.75 0 0 1 1.5 0v4A4.75 4.75 0 0 1 12 15.25H8Z" />
                </svg>
              )}
            </button>
          ) : null}
        </div>
      </td>
      <td className="py-2 pr-4 text-sm text-gray-700">{utenza.importo_0648 ?? "—"}</td>
      <td className="py-2 pr-4 text-sm text-gray-700">{utenza.importo_0985 ?? "—"}</td>
      <td className="py-2 text-sm">
        {utenza.cco ? (
          <button
            type="button"
            className="flex items-center gap-1 text-xs font-medium text-[#1D4E35] hover:underline"
            disabled={capacitasLinkBusy}
            onClick={() => void onOpenCertificato(utenza)}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
              <path d="M6.22 8.72a.75.75 0 0 0 1.06 1.06l5.22-5.22v1.69a.75.75 0 0 0 1.5 0v-3.5a.75.75 0 0 0-.75-.75h-3.5a.75.75 0 0 0 0 1.5h1.69L6.22 8.72Z" />
              <path d="M3.5 6.75c0-.69.56-1.25 1.25-1.25H7A.75.75 0 0 0 7 4H4.75A2.75 2.75 0 0 0 2 6.75v4.5A2.75 2.75 0 0 0 4.75 14h4.5A2.75 2.75 0 0 0 12 11.25V9a.75.75 0 0 0-1.5 0v2.25c0 .69-.56 1.25-1.25 1.25h-4.5c-.69 0-1.25-.56-1.25-1.25v-4.5Z" />
            </svg>
            {capacitasLinkBusy ? "Apertura…" : "Visualizza su Capacitas"}
          </button>
        ) : null}
      </td>
    </tr>
  );
}
