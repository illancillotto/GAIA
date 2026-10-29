import Link from "next/link";

import type { OperatorDetailResponse, OperatorFuelLogSummary } from "@/features/operazioni/api/client";

function formatOperatorMetricNumber(value: string | null | undefined, suffix: string): string {
  if (value == null || value === "") {
    return "—";
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return "—";
  }
  const formatted = parsed.toLocaleString("it-IT", {
    minimumFractionDigits: Number.isInteger(parsed) ? 0 : 1,
    maximumFractionDigits: Number.isInteger(parsed) ? 0 : 1,
  });
  return `${formatted} ${suffix}`;
}

function formatOperatorCurrency(value: string | null | undefined): string {
  if (value == null || value === "") {
    return "—";
  }
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(parsed)
    : "—";
}

function formatOperatorDateTime(value: string | null | undefined): string {
  if (!value) {
    return "—";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }
  return parsed.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatOperatorFuelOdometer(value: string | null | undefined): string {
  if (value == null || value === "") {
    return "0 km";
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return "0 km";
  }
  return `${parsed.toLocaleString("it-IT", {
    minimumFractionDigits: Number.isInteger(parsed) ? 0 : 1,
    maximumFractionDigits: Number.isInteger(parsed) ? 0 : 1,
  })} km`;
}

function OperatorStatTile({
  label,
  value,
  valueSize,
}: {
  label: string;
  value: string;
  valueSize: "text-lg" | "text-sm";
}) {
  return (
    <div className="rounded-xl border border-[#eef2ec] bg-[#fafbf8] px-3 py-2.5">
      <p className="text-[10px] uppercase tracking-[0.14em] text-gray-500">{label}</p>
      <p className={`mt-1 ${valueSize} font-semibold text-gray-900`}>{value}</p>
    </div>
  );
}

function OperatorProfileRow({ label, value }: { label: string; value: string | null }) {
  return (
    <p><span className="font-medium text-gray-900">{`${label}:`}</span> {value ?? "—"}</p>
  );
}

function OperatorProfileCard({ detail }: { detail: OperatorDetailResponse }) {
  return (
    <div className="rounded-2xl border border-[#e4e8e2] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Profilo</p>
      <div className="mt-3 space-y-2 text-sm text-gray-600">
        <OperatorProfileRow label="Ruolo" value={detail.operator.role} />
        <OperatorProfileRow label="Email" value={detail.operator.email} />
        <OperatorProfileRow label="Username" value={detail.operator.username} />
        <OperatorProfileRow label="Stato" value={detail.operator.enabled ? "Abilitato" : "Disabilitato"} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {detail.current_fuel_cards.length > 0 ? detail.current_fuel_cards.map((card) => (
          <span key={card.id} className="rounded-full border border-[#d5e2d8] bg-[#edf5f0] px-3 py-1 text-xs font-semibold text-[#1D4E35]">
            {card.codice || card.pan}
          </span>
        )) : (
          <span className="text-xs text-gray-500">Nessuna fuel card assegnata.</span>
        )}
      </div>
    </div>
  );
}

function OperatorLatestFuelCard({ fuelLogs }: { fuelLogs: OperatorFuelLogSummary[] }) {
  const latestFuelLog: OperatorFuelLogSummary | undefined = fuelLogs[0];

  return (
    <div className="rounded-2xl border border-[#e4e8e2] bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Ultimo rifornimento</p>
          <p className="mt-1 text-xs text-gray-500">Dati carburante utili anche se la sessione mezzo non è stata ancora chiusa.</p>
        </div>
        <span className="rounded-full border border-[#d5e2d8] bg-[#edf5f0] px-3 py-1 text-xs font-semibold text-[#1D4E35]">
          {fuelLogs.length} record
        </span>
      </div>
      {latestFuelLog ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <OperatorStatTile label="Data" value={formatOperatorDateTime(latestFuelLog.fueled_at)} valueSize="text-sm" />
          <OperatorStatTile label="Litri" value={formatOperatorMetricNumber(latestFuelLog.liters, "L")} valueSize="text-lg" />
          <OperatorStatTile label="Costo" value={formatOperatorCurrency(latestFuelLog.total_cost)} valueSize="text-lg" />
          <OperatorStatTile label="Km carburante" value={formatOperatorFuelOdometer(latestFuelLog.odometer_km)} valueSize="text-lg" />
          <div className="rounded-xl border border-[#eef2ec] bg-white px-3 py-2.5 sm:col-span-2 lg:col-span-4">
            <p className="text-[10px] uppercase tracking-[0.14em] text-gray-500">Contesto</p>
            <p className="mt-1 text-sm text-gray-700">
              {latestFuelLog.vehicle_label}
              {latestFuelLog.station_name ? ` · ${latestFuelLog.station_name}` : ""}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-[#d5e2d8] bg-[#fafbf8] px-4 py-4 text-sm text-gray-500">
          Nessun rifornimento disponibile per questo operatore.
        </div>
      )}
    </div>
  );
}

export function OperatorQuickModalDetail({
  detail,
  operatorId,
  onClose,
}: {
  detail: OperatorDetailResponse;
  operatorId: string | null;
  onClose: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <OperatorProfileCard detail={detail} />

        <div className="rounded-2xl border border-[#e4e8e2] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Sintesi</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <OperatorStatTile label="Km" value={formatOperatorMetricNumber(detail.stats.total_km_travelled, "km")} valueSize="text-lg" />
            <OperatorStatTile label="Litri" value={formatOperatorMetricNumber(detail.stats.total_liters, "L")} valueSize="text-lg" />
            <OperatorStatTile label="Costo" value={formatOperatorCurrency(detail.stats.total_fuel_cost)} valueSize="text-lg" />
            <OperatorStatTile label="Mezzo più usato" value={detail.stats.most_used_vehicle?.vehicle_label ?? "—"} valueSize="text-sm" />
          </div>
        </div>
      </div>

      <OperatorLatestFuelCard fuelLogs={detail.recent_fuel_logs} />

      <div className="flex items-center justify-end gap-3">
        <Link
          href={`/operazioni/operatori?operatorId=${operatorId}&from=analisi`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className="btn-primary text-sm"
        >
          Apri pagina operatore
        </Link>
      </div>
    </div>
  );
}
