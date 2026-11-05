import Link from "next/link";

import type { CaseAction } from "@/app/operazioni/pratiche/[id]/pratica-detail-actions";
import { OperazioniCollectionPanel, OperazioniInfoGrid } from "@/components/operazioni/collection-layout";
import { downloadAttachment } from "@/features/operazioni/api/client";

// Transitions shown in "Azioni pratica", in display order, with the statuses that enable each one.
const caseActionButtons: { action: CaseAction; label: string; className: string; statuses: string[] }[] = [
  { action: "assign", label: "Assegna a me", className: "btn-secondary", statuses: ["open"] },
  { action: "acknowledge", label: "Prendi in carico", className: "btn-secondary", statuses: ["assigned"] },
  { action: "start", label: "Avvia lavorazione", className: "btn-secondary", statuses: ["assigned", "acknowledged", "reopened"] },
  { action: "resolve", label: "Risolvi", className: "btn-secondary", statuses: ["in_progress", "reopened"] },
  { action: "close", label: "Chiudi pratica", className: "btn-primary", statuses: ["resolved", "in_progress"] },
  { action: "reopen", label: "Riapri", className: "btn-secondary", statuses: ["closed", "resolved"] },
];

export function formatCaseDate(value: unknown, fallback: string) {
  return value ? new Date(value as string).toLocaleString("it-IT") : fallback;
}

export function PraticaClassificationPanel({ caseData }: { caseData: Record<string, unknown> }) {
  return (
    <OperazioniCollectionPanel
      title="Classificazione pratica"
      description="Informazioni di contesto utili per assegnazione, priorita e lettura amministrativa."
      count={8}
    >
      <OperazioniInfoGrid
        items={[
          { label: "Numero pratica", value: String(caseData.case_number ?? "—") },
          { label: "Categoria", value: String((caseData.category as Record<string, unknown>)?.name ?? "—") },
          { label: "Gravita", value: String((caseData.severity as Record<string, unknown>)?.name ?? "—") },
          { label: "Segnalazione", value: String((caseData.source_report as Record<string, unknown>)?.report_number ?? "—") },
          { label: "Assegnata a", value: caseData.assigned_to_user_id ? `ID ${String(caseData.assigned_to_user_id)}` : "Non assegnata" },
          { label: "Team assegnato", value: caseData.assigned_team_id ? `ID ${String(caseData.assigned_team_id)}` : "—" },
          { label: "Priorità", value: caseData.priority_rank != null ? String(caseData.priority_rank) : "—" },
          { label: "Creazione", value: formatCaseDate(caseData.created_at, "—") },
        ]}
      />
    </OperazioniCollectionPanel>
  );
}

export function PraticaOperatorPathPanel({ sourceReportId, context }: { sourceReportId: string; context: string | null }) {
  return (
    <OperazioniCollectionPanel
      title="Percorso operatore"
      description="Shortcut per il flusso mini-app e per tornare alla segnalazione sorgente senza passare dalla console desktop."
      count={(sourceReportId ? 1 : 0) + (context === "miniapp" ? 1 : 0) + 1}
    >
      <div className="flex flex-wrap gap-3">
        {sourceReportId ? (
          <Link
            href={`/operazioni/segnalazioni/${sourceReportId}${context === "miniapp" ? "?context=miniapp" : ""}`}
            className="btn-secondary"
          >
            Apri segnalazione sorgente
          </Link>
        ) : null}
        {context === "miniapp" ? (
          <Link href="/operazioni/miniapp/liste" className="btn-secondary">
            Torna a liste personali
          </Link>
        ) : null}
        <Link href="/operazioni/miniapp" className="btn-secondary">
          Apri mini-app
        </Link>
      </div>
    </OperazioniCollectionPanel>
  );
}

type PraticaWorkflowPanelProps = {
  caseData: Record<string, unknown>;
  attachments: Record<string, unknown>[];
  openAttachmentPreview: (attachment: Record<string, unknown>) => Promise<void>;
  setError: (error: string | null) => void;
};

export function PraticaWorkflowPanel({ caseData, attachments, openAttachmentPreview, setError }: PraticaWorkflowPanelProps) {
  return (
    <OperazioniCollectionPanel
      title="Tappe workflow"
      description="Marcatori temporali principali per presa in carico, lavorazione, risoluzione e chiusura."
      count={4 + attachments.length}
    >
      <OperazioniInfoGrid
        items={[
          { label: "Presa in carico", value: formatCaseDate(caseData.acknowledged_at, "—") },
          { label: "Avvio lavorazione", value: formatCaseDate(caseData.started_at, "—") },
          { label: "Risoluzione", value: formatCaseDate(caseData.resolved_at, "—") },
          { label: "Chiusura", value: formatCaseDate(caseData.closed_at, "—") },
        ]}
      />
      {caseData.resolution_note ? (
        <div className="mt-4 rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] p-4 text-sm text-gray-700">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Nota di risoluzione</p>
          <p className="mt-2 leading-6">{String(caseData.resolution_note)}</p>
        </div>
      ) : null}
      {attachments.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Allegati pratica</p>
          <div className="mt-3 space-y-3">
            {attachments.map((attachment) => (
              <div key={String(attachment.id)} className="rounded-[24px] border border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-900">{String(attachment.original_filename ?? "Allegato")}</p>
                    <p className="mt-1 truncate text-xs leading-5 text-gray-500">
                      {String(attachment.mime_type ?? "tipo sconosciuto")}
                      {attachment.file_size_bytes != null ? ` · ${String(attachment.file_size_bytes)} bytes` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">
                    {String(attachment.attachment_type ?? "file")}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void openAttachmentPreview(attachment)
                    }
                  >
                    Anteprima
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void downloadAttachment(
                        String(attachment.id),
                        String(attachment.original_filename ?? "attachment"),
                      ).catch((e) =>
                        setError(e instanceof Error ? e.message : "Errore download allegato"),
                      )
                    }
                  >
                    Scarica
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </OperazioniCollectionPanel>
  );
}

type PraticaActionsPanelProps = {
  caseData: Record<string, unknown>;
  actionNote: string;
  setActionNote: (actionNote: string) => void;
  isSubmitting: boolean;
  runCaseAction: (action: CaseAction) => Promise<void>;
};

export function PraticaActionsPanel({ caseData, actionNote, setActionNote, isSubmitting, runCaseAction }: PraticaActionsPanelProps) {
  return (
    <OperazioniCollectionPanel
      title="Azioni pratica"
      description="Transizioni di stato disponibili in base alla fase corrente del workflow."
      count={["closed", "resolved"].includes(String(caseData.status)) ? 2 : 4}
    >
      <label className="block">
        <span className="label-caption">Nota operativa</span>
        <textarea
          className="form-control mt-2 min-h-24"
          value={actionNote}
          onChange={(event) => setActionNote(event.target.value)}
          placeholder="Aggiungi una nota per assegnazione, presa in carico o chiusura"
        />
      </label>
      <div className="mt-4 flex flex-wrap gap-3">
        {caseActionButtons
          .filter((button) => button.statuses.includes(String(caseData.status)))
          .map((button) => (
            <button
              key={button.action}
              type="button"
              className={button.className}
              disabled={isSubmitting}
              onClick={() => void runCaseAction(button.action)}
            >
              {isSubmitting ? "Invio..." : button.label}
            </button>
          ))}
      </div>
    </OperazioniCollectionPanel>
  );
}
