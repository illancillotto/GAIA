import { formatDateTime } from "@/lib/presentation";
import type { AnagraficaCatastoDocument } from "@/types/api";

import type { SubjectVisuraRequestInfo } from "@/components/utenze/utenze-subject-visura-card";

type SubjectLatestVisuraPanelProps = {
  latestVisura: AnagraficaCatastoDocument;
  onPreviewLatest: (document: AnagraficaCatastoDocument) => void | Promise<void>;
};

export function SubjectLatestVisuraPanel({ latestVisura, onPreviewLatest }: SubjectLatestVisuraPanelProps) {
  return (
    <div className="mt-4 rounded-xl border border-emerald-100 bg-white px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Ultima visura scaricata</p>
          <p className="mt-1 text-sm font-medium text-gray-900">{formatDateTime(latestVisura.created_at)}</p>
          <p className="mt-1 text-xs text-gray-500">{latestVisura.filename}</p>
        </div>
        <button
          className="text-sm font-medium text-[#1D4E35] transition hover:text-[#163a29]"
          type="button"
          onClick={() => void onPreviewLatest(latestVisura)}
        >
          Visualizza visura
        </button>
      </div>
    </div>
  );
}

type SubjectVisuraRequestSummaryProps = {
  requestState: SubjectVisuraRequestInfo | null;
};

export function SubjectVisuraRequestSummary({ requestState }: SubjectVisuraRequestSummaryProps) {
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] 2xl:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="rounded-xl border border-white/70 bg-white px-3 py-2">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Tipo soggetto</p>
        <p className="mt-1 text-sm text-gray-800">{requestState?.subjectKind ?? "Non disponibile"}</p>
      </div>
      <div className="min-w-0 rounded-xl border border-white/70 bg-white px-3 py-2">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Identificativo</p>
        <p className="mt-1 break-words text-sm text-gray-800">
          {requestState ? `${requestState.identifierLabel}: ${requestState.identifier}` : "Codice fiscale o partita IVA mancanti"}
        </p>
      </div>
      <div className="rounded-xl border border-white/70 bg-white px-3 py-2 sm:col-span-2 2xl:col-span-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Profilo richiesta</p>
        <p className="mt-1 text-sm text-gray-800">Attualita · Sintetica</p>
      </div>
    </div>
  );
}
