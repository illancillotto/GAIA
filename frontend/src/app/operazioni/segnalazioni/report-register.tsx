import { OperazioniList, OperazioniListLink } from "@/components/operazioni/collection-layout";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangleIcon } from "@/components/ui/icons";

const caseLinkStatus = {
  linked: { label: "Con pratica", tone: "bg-emerald-50 text-emerald-700" },
  unlinked: { label: "Senza pratica", tone: "bg-amber-50 text-amber-700" },
};

export function SegnalazioniReportRegister({
  isLoading,
  reports,
}: {
  isLoading: boolean;
  reports: Record<string, unknown>[];
}) {
  return (
    <div className="mt-1">
      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento segnalazioni in corso.</p>
      ) : reports.length === 0 ? (
        <EmptyState
          icon={AlertTriangleIcon}
          title="Nessuna segnalazione"
          description="Non risultano segnalazioni registrate."
        />
      ) : (
        <OperazioniList>
          {reports.map((report) => {
            const linkStatus = report.internal_case_id ? caseLinkStatus.linked : caseLinkStatus.unlinked;
            return (
              <OperazioniListLink
                key={String(report.id)}
                href={`/operazioni/segnalazioni/${report.id as string}`}
                title={String(report.title ?? "Senza titolo")}
                meta={`${String(report.report_number ?? "Segnalazione senza numero")}${report.created_at ? ` · ${new Date(report.created_at as string).toLocaleDateString("it-IT")}` : ""}`}
                status={linkStatus.label}
                statusTone={linkStatus.tone}
                aside={
                  <span className="rounded-full border border-[#e2e6e1] bg-[#f6f7f4] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5d695f]">
                    {String(report.status ?? "submitted")}
                  </span>
                }
              />
            );
          })}
        </OperazioniList>
      )}
    </div>
  );
}
