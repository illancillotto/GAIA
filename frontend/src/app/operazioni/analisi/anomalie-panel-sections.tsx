import { Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { MetricCard } from "@/components/ui/metric-card";
import { AlertTriangleIcon } from "@/components/ui/icons";

import type { AnomaliesData, AnomalyItem } from "./use-anomalie-panel-state";

export const ANOMALY_LABELS: Record<string, string> = {
  orphan_session: "Sessione non chiusa",
  driver_mismatch: "Guidatore non autorizzato",
  excessive_fuel: "Rifornimento eccessivo",
  unmatched_refuel: "Rifornimento non abbinato",
  hours_discrepancy: "Discrepanza ore",
  inactive_vehicle: "Mezzo dismesso",
  inactive_operator: "Operatore non più attivo",
  orphan_fuel_card: "Tessera orfana",
};
const SEVERITY_BADGE: Record<string, string> = {
  high: "bg-rose-100 text-rose-700 border border-rose-200",
  medium: "bg-amber-100 text-amber-700 border border-amber-200",
  low: "bg-sky-100 text-sky-700 border border-sky-200",
};
const SEVERITY_LABEL: Record<string, string> = { high: "Alta", medium: "Media", low: "Bassa" };

// High and medium severity cards share the same shape: only label, count, caption and alert variant differ.
export function SeverityMetricCard({
  label,
  count,
  sub,
  alertVariant,
}: {
  label: string;
  count: number;
  sub: string;
  alertVariant: "danger" | "warning";
}) {
  return <MetricCard label={label} value={count ?? 0} sub={sub} variant={count > 0 ? alertVariant : "default"} />;
}

// Body of the "Anomalie per severità" card: pie chart of the severity counts or its empty state.
export function AnomalySeverityChart({ data }: { data: AnomaliesData }) {
  const sevData = Object.entries(data.by_severity).map(([k, v]) => ({
    name: SEVERITY_LABEL[k] ?? k,
    value: v,
    color: k === "high" ? "#ef4444" : k === "medium" ? "#f59e0b" : "#3b82f6",
  }));

  return sevData.length === 0 ? (
    <p className="py-8 text-center text-sm text-gray-400">Nessuna anomalia</p>
  ) : (
    <ResponsiveContainer width="100%" height={180}>
      <PieChart>
        <Pie
          data={sevData.map((d) => ({ ...d, fill: d.color }))}
          dataKey="value"
          nameKey="name"
          cx="50%" cy="50%" outerRadius={70}
        />
        <Tooltip />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}

// One row of the "Lista anomalie rilevate" card, with its detail chips and the operator shortcut.
export function AnomalyListItem({
  item,
  chips,
  setOperatorModal,
}: {
  item: AnomalyItem;
  chips: { label: string; value: string; href?: string }[];
  setOperatorModal: (operator: { id: string; name: string | null }) => void;
}) {
  const details = item.details as Record<string, unknown>;
  const orphanOperatorId = item.type === "orphan_session" && typeof details.operator_id === "string" ? details.operator_id : "";
  const linkedOperatorName = typeof details.operator_name === "string" ? details.operator_name : null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3">
      <AlertTriangleIcon className={`mt-0.5 h-4 w-4 shrink-0 ${item.severity === "high" ? "text-rose-500" : item.severity === "medium" ? "text-amber-500" : "text-sky-500"}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-gray-800">{item.description}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${SEVERITY_BADGE[item.severity] ?? ""}`}>
            {SEVERITY_LABEL[item.severity] ?? item.severity}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-gray-500">
          {ANOMALY_LABELS[item.type] ?? item.type}
          {item.entity_label ? ` · ${item.entity_label}` : ""}
          {" · "}{new Date(item.detected_at).toLocaleDateString("it-IT")}
        </p>
        {(chips.length > 0 || orphanOperatorId !== "") && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {chips.map((chip) =>
              chip.href ? (
                <a
                  key={chip.label}
                  href={chip.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] text-sky-700 hover:bg-sky-100"
                >
                  <span className="font-medium text-sky-400">{chip.label}</span>
                  {chip.value} ↗
                </a>
              ) : (
                <span key={chip.label} className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-0.5 text-[11px] text-gray-600">
                  <span className="font-medium text-gray-400">{chip.label}</span>
                  {chip.value}
                </span>
              )
            )}
            {orphanOperatorId !== "" ? (
              <button
                type="button"
                onClick={() => setOperatorModal({ id: orphanOperatorId, name: linkedOperatorName })}
                className="rounded-full border border-[#d5e2d8] bg-white px-3 py-1 text-xs font-semibold text-[#1D4E35] transition hover:bg-[#edf5f0]"
              >
                Visualizza operatore
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
