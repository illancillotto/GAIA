import type { ReactNode } from "react";

import type { ImportSnapshotAnalysis } from "@/features/organigramma/organigramma-snapshot-context";

export function ReplaceImportConfirmModal({
  entityLabel,
  filename,
  summary,
  confirmText,
  busy,
  onChangeConfirmText,
  onClose,
  onConfirm,
}: {
  entityLabel: string;
  filename: string | null;
  summary: ImportSnapshotAnalysis | null;
  confirmText: string;
  busy: boolean;
  onChangeConfirmText: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const confirmationPhrase = "SOSTITUISCI";
  const hasBlockingIssues = Boolean(summary?.errors.length);
  const canConfirm = confirmText.trim() === confirmationPhrase && !busy && !hasBlockingIssues;
  const inputCls = "w-full rounded-xl border border-[#e6d3d3] bg-[#fff8f8] px-3 py-2 text-[13px] outline-none focus:border-[#ba1a1a] focus:ring-2 focus:ring-[#ba1a1a]/20";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#051b12]/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-2xl border border-[#e6d3d3] bg-white p-5 shadow-[0_24px_70px_rgba(15,23,42,0.25)]">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#fdf2f2] text-[#ba1a1a]">!</span>
          <h3 className="font-serif text-[18px] font-semibold text-[#7a1d1d]">Conferma sostituzione {entityLabel}</h3>
        </div>
        <div className="mt-4 rounded-xl border border-[#f1d0d0] bg-[#fff7f7] p-4 text-[12.5px] text-[#7a1d1d]">
          <p className="font-semibold">Questa operazione sostituisce {entityLabel} corrente.</p>
          <p className="mt-2">Verranno rimpiazzate unità, assegnazioni e override presenti in GAIA con il contenuto del file JSON selezionato.</p>
          {filename ? <p className="mt-2 text-[12px] text-[#9a3b3b]">File selezionato: <span className="font-medium">{filename}</span></p> : null}
        </div>
        {summary ? <ImportSnapshotSummary summary={summary} /> : null}
        <label className="mt-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9a3b3b]">
            Digita {confirmationPhrase} per continuare
          </span>
          <input
            className={inputCls}
            value={confirmText}
            onChange={(event) => onChangeConfirmText(event.target.value)}
            placeholder={confirmationPhrase}
          />
        </label>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#e6ebe5] px-3.5 py-2 text-[12.5px] font-medium text-[#3a4a3f] hover:bg-[#f5f9f4]"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className="rounded-xl bg-[#ba1a1a] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#a11414] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "Import..." : "Conferma replace"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImportSnapshotSummary({ summary }: { summary: ImportSnapshotAnalysis }) {
  const stats = [
    { label: "Schema", value: summary.schemaVersion ?? "n/d" },
    { label: "Unità", value: summary.units },
    { label: "Assegnazioni", value: summary.assignments },
    { label: "Override", value: summary.overrides },
  ];

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl border border-[#f1d0d0] bg-[#fff7f7] px-3 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9a3b3b]">{stat.label}</p>
            <p className="mt-1 text-lg font-semibold text-[#7a1d1d]">{stat.value}</p>
          </div>
        ))}
      </div>
      {summary.errors.length ? (
        <ImportIssueList
          className="mt-4 rounded-xl border border-[#e8b6b6] bg-[#fff1f1] p-4 text-[12.5px] text-[#7a1d1d]"
          title="Problemi bloccanti nel file JSON"
          issues={summary.errors}
        >
          <p className="mt-2 text-[12px] text-[#9a3b3b]">
            Correggi il file prima di usare la modalità replace.
          </p>
        </ImportIssueList>
      ) : null}
      {summary.warnings.length ? (
        <ImportIssueList
          className="mt-4 rounded-xl border border-[#ecd9a2] bg-[#fff9ea] p-4 text-[12.5px] text-[#72510b]"
          title="Avvisi da verificare"
          issues={summary.warnings}
        />
      ) : null}
    </>
  );
}

function ImportIssueList({
  className,
  title,
  issues,
  children,
}: {
  className: string;
  title: string;
  issues: string[];
  children?: ReactNode;
}) {
  return (
    <div className={className}>
      <p className="font-semibold">{title}</p>
      <ul className="mt-2 list-disc pl-5">
        {issues.map((issue) => (
          <li key={issue}>{issue}</li>
        ))}
      </ul>
      {children}
    </div>
  );
}
