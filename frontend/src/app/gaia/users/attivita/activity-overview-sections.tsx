import Link from "next/link";

import type { UserPresenceSummary } from "@/types/api";

import type { ActivityRouteBucket } from "./activity-sections";

type ActivityIntroCardProps = {
  summary: UserPresenceSummary;
};

export function ActivityIntroCard({ summary }: ActivityIntroCardProps) {
  return (
    <article className="rounded-[28px] border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">MVP presenza</p>
          <h3 className="mt-2 text-2xl font-semibold text-gray-900">Attivi negli ultimi {summary.window_minutes} minuti</h3>
          <p className="mt-2 max-w-3xl text-sm text-gray-600">
            Questa vista usa heartbeat client-side autenticato. Misura attività recente e pagina aperta, non una sessione live websocket.
          </p>
        </div>
        <Link
          href="/gaia/users"
          className="inline-flex items-center rounded-full border border-[#1D4E35]/20 px-4 py-2 text-sm font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
        >
          Torna a utenti GAIA
        </Link>
      </div>
    </article>
  );
}

type ActivityBucketChipsProps = {
  summary: UserPresenceSummary;
  routeBuckets: ActivityRouteBucket[];
  routeFilter: string;
  onRouteFilterChange: (value: string) => void;
};

export function ActivityBucketChips({ summary, routeBuckets, routeFilter, onRouteFilterChange }: ActivityBucketChipsProps) {
  return (
    <>
      {summary.by_module.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {summary.by_module.map((bucket) => (
            <span key={bucket.module_key} className="rounded-full bg-[#EAF3E8] px-3 py-1 text-xs font-medium text-[#1D4E35]">
              {bucket.module_key}: {bucket.count}
            </span>
          ))}
        </div>
      ) : null}

      {routeBuckets.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {routeBuckets.slice(0, 6).map((bucket) => (
            <button
              key={bucket.label}
              type="button"
              onClick={() => onRouteFilterChange(bucket.label)}
              className="rounded-full border border-[#dfe7dc] bg-white px-3 py-1 text-xs font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
            >
              {bucket.label} · {bucket.count}
            </button>
          ))}
          {routeFilter !== "all" ? (
            <button
              type="button"
              onClick={() => onRouteFilterChange("all")}
              className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 transition hover:bg-gray-50"
            >
              Reset percorso
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
