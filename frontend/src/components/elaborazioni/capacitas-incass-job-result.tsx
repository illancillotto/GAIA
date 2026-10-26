import { ElaborazioneMiniStat } from "@/components/elaborazioni/module-chrome";
import type { CapacitasInCassSyncJobResult } from "@/types/api";

export function CapacitasItemStatusBadge({ status, successStatus }: { status: string; successStatus: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
        status === successStatus
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : status === "failed"
            ? "bg-rose-50 text-rose-700 ring-rose-200"
            : "bg-amber-50 text-amber-700 ring-amber-200"
      }`}
    >
      {status}
    </span>
  );
}

interface CapacitasIncassJobResultProps {
  jobId: number;
  result: CapacitasInCassSyncJobResult;
  progress: number;
  totalSubjects: number;
}

function CapacitasIncassItemsTable({ jobId, result, totalSubjects }: Omit<CapacitasIncassJobResultProps, "progress">) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Soggetto</th>
            <th>Identificativo</th>
            <th>Stato</th>
            <th>Avvisi</th>
            <th>Pagamenti</th>
            <th>Errore</th>
          </tr>
        </thead>
        <tbody>
          {result.items.slice(0, 12).map((item, index) => (
            <tr key={`${jobId}-${item.subject_id}-${item.identifier ?? "none"}-${index}`}>
              <td className="text-sm text-gray-700">
                <div className="font-medium text-gray-900">{item.display_name ?? item.subject_id}</div>
                <div className="text-xs text-gray-500">{item.subject_id}</div>
              </td>
              <td className="text-sm text-gray-700">{item.identifier ?? "—"}</td>
              <td>
                <CapacitasItemStatusBadge status={item.status} successStatus="synced" />
              </td>
              <td className="text-sm text-gray-700">
                {item.notices_synced}/{item.notices_found}
              </td>
              <td className="text-sm text-gray-700">
                {(item.paid_notices ?? 0)}/{(item.partial_notices ?? 0)}/{(item.unpaid_notices ?? 0)}
                {(item.newly_paid_notices ?? 0) > 0 ? (
                  <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                    +{item.newly_paid_notices} pagati
                  </span>
                ) : null}
              </td>
              <td className="text-sm text-gray-700">{item.error ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.items_truncated ? (
        <p className="mt-2 text-xs text-gray-400">
          Anteprima dei primi {result.items.length} soggetti su {totalSubjects}.
        </p>
      ) : null}
    </div>
  );
}

export function CapacitasIncassJobResult({ jobId, result, progress, totalSubjects }: CapacitasIncassJobResultProps) {
  return (
    <>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <ElaborazioneMiniStat eyebrow="Soggetti processati" value={result.processed_subjects} description={`${result.failed_subjects} con errore.`} compact tone={result.failed_subjects > 0 ? "warning" : "success"} />
        <ElaborazioneMiniStat eyebrow="Avvisi trovati" value={result.notices_found} description="Record individuati sul portale pagamenti." compact />
        <ElaborazioneMiniStat eyebrow="Avvisi sincronizzati" value={result.notices_synced} description="Record persistiti su GAIA." compact tone={result.notices_synced > 0 ? "success" : "default"} />
        <ElaborazioneMiniStat eyebrow="Stato pagamenti" value={`${result.paid_notices ?? 0}/${result.partial_notices ?? 0}/${result.unpaid_notices ?? 0}`} description="Pagati / parziali / non pagati rilevati." compact />
        <ElaborazioneMiniStat eyebrow="Nuovi pagati" value={result.newly_paid_notices ?? 0} description={`${result.payment_status_changed ?? 0} cambi stato pagamento.`} compact tone={(result.newly_paid_notices ?? 0) > 0 ? "success" : "default"} />
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#dfe9df]">
        <div className="h-full rounded-full bg-[#1D4E35] transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>
      {result.items.length > 0 ? (
        <CapacitasIncassItemsTable jobId={jobId} result={result} totalSubjects={totalSubjects} />
      ) : null}
    </>
  );
}
