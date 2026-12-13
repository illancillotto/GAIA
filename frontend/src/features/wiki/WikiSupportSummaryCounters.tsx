import type { WikiMyRequestsSummary } from "@/types/api";

type WikiSupportSummaryCountersProps = {
  summary: WikiMyRequestsSummary | null;
};

export function WikiSupportSummaryCounters({ summary }: WikiSupportSummaryCountersProps) {
  return (
    <section className="grid grid-cols-2 gap-3">
      <div className="rounded-[24px] border border-[#e3e6dc] bg-white p-4 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Aggiornamenti</p>
        <p className="mt-2 text-2xl font-semibold text-[#223d30]">{summary?.unread_updates ?? 0}</p>
        <p className="mt-1 text-xs text-gray-500">da leggere</p>
      </div>
      <div className="rounded-[24px] border border-[#e3e6dc] bg-white p-4 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Attese tue</p>
        <p className="mt-2 text-2xl font-semibold text-[#223d30]">{summary?.waiting_user_requests ?? 0}</p>
        <p className="mt-1 text-xs text-gray-500">in waiting user</p>
      </div>
      <div className="rounded-[24px] border border-[#e3e6dc] bg-white p-4 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Aperte</p>
        <p className="mt-2 text-2xl font-semibold text-[#223d30]">{summary?.open_requests ?? 0}</p>
        <p className="mt-1 text-xs text-gray-500">casi attivi</p>
      </div>
      <div className="rounded-[24px] border border-[#e3e6dc] bg-white p-4 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Feedback atteso</p>
        <p className="mt-2 text-2xl font-semibold text-[#223d30]">{summary?.resolved_feedback_pending ?? 0}</p>
        <p className="mt-1 text-xs text-gray-500">chiuse senza riscontro</p>
      </div>
    </section>
  );
}
