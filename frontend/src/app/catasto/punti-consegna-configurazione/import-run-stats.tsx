import type { CatDeliveryPointsImportRunResponse } from "@/types/catasto";

type ImportRunCounter = "points_processed" | "canals_processed" | "meter_readings_linked" | "meter_readings_unlinked";

const IMPORT_RUN_STATS: ReadonlyArray<{ label: string; counter: ImportRunCounter }> = [
  { label: "Punti processati", counter: "points_processed" },
  { label: "Canali processati", counter: "canals_processed" },
  { label: "Letture collegate", counter: "meter_readings_linked" },
  { label: "Letture non collegate", counter: "meter_readings_unlinked" },
];

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    </article>
  );
}

export function ImportRunStats({ run }: { run: CatDeliveryPointsImportRunResponse }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {IMPORT_RUN_STATS.map(({ label, counter }) => (
        <StatCard key={counter} label={label} value={(run[counter] ?? 0).toLocaleString("it-IT")} />
      ))}
    </div>
  );
}
