import type { GpsTrackPoint } from "@/components/operazioni/gps-track-map";
import { formatCoordinate, formatTimestamp, GpsTrackTimeline } from "@/components/operazioni/gps-track-timeline";

export type GpsBounds = {
  min_latitude: number | null;
  max_latitude: number | null;
  min_longitude: number | null;
  max_longitude: number | null;
};

export type GpsSummary = {
  provider_name?: string | null;
  provider_track_id?: string | null;
  source_type?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  total_distance_km?: number | null;
  total_duration_seconds?: number | null;
};

type GpsTrackViewerDetailsProps = {
  points: GpsTrackPoint[];
  bounds: GpsBounds | null;
  summary: GpsSummary | null;
  viewerMode: string | null;
  usesRawPayload: boolean;
};

const BOUNDS_FIELDS = [
  ["Lat min", "min_latitude"],
  ["Lat max", "max_latitude"],
  ["Lon min", "min_longitude"],
  ["Lon max", "max_longitude"],
] as const;

function formatSummaryValue(value: string | number | null | undefined, suffix: string) {
  return value == null ? "—" : `${value}${suffix}`;
}

function SummaryRow({
  label,
  value,
  valueClassName = "font-semibold text-gray-900",
}: {
  label: string;
  value: string | number;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>{label}</span>
      <span className={valueClassName}>{value}</span>
    </div>
  );
}

export function GpsTrackViewerDetails({ points, bounds, summary, viewerMode, usesRawPayload }: GpsTrackViewerDetailsProps) {
  const endpoints: [string, GpsTrackPoint | undefined][] = [
    ["Start", points[0]],
    ["End", points.at(-1)],
  ];

  return (
    <div className="min-h-0 overflow-auto bg-[#fbfcfa] p-5">
      <div className="space-y-4">
        <div className="rounded-[24px] border border-[#e6ebe5] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Modalità</p>
          <p className="mt-2 text-sm font-semibold text-gray-900">
            {viewerMode === "track" ? "Traccia completa" : "Segmento sintetico"}
          </p>
          <p className="mt-2 text-sm text-gray-600">
            {usesRawPayload
              ? "La mappa usa i punti estratti dal payload GPS grezzo."
              : "La mappa usa start/end dal summary perché il payload non espone la polilinea completa."}
          </p>
        </div>

        <div className="rounded-[24px] border border-[#e6ebe5] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Metriche</p>
          <div className="mt-3 space-y-3 text-sm text-gray-700">
            <SummaryRow label="Punti disponibili" value={points.length} />
            <SummaryRow label="Distanza" value={formatSummaryValue(summary?.total_distance_km, " km")} />
            <SummaryRow label="Durata" value={formatSummaryValue(summary?.total_duration_seconds, " sec")} />
            <SummaryRow
              label="Provider"
              value={formatSummaryValue(summary?.provider_name, "")}
              valueClassName="truncate font-semibold text-gray-900"
            />
          </div>
        </div>

        <div className="rounded-[24px] border border-[#e6ebe5] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Coordinate</p>
          <div className="mt-3 space-y-3 text-sm text-gray-700">
            {endpoints.map(([label, point]) => (
              <div key={label}>
                <p className="font-semibold text-gray-900">{label}</p>
                <p className="mt-1">
                  {formatCoordinate(point?.latitude)} / {formatCoordinate(point?.longitude)}
                </p>
                <p className="mt-1 text-xs text-gray-500">{formatTimestamp(point?.timestamp)}</p>
              </div>
            ))}
          </div>
        </div>

        <GpsTrackTimeline points={points} />

        <div className="rounded-[24px] border border-[#e6ebe5] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Bounds</p>
          <div className="mt-3 grid gap-3 text-sm text-gray-700 sm:grid-cols-2">
            {BOUNDS_FIELDS.map(([label, field]) => (
              <div key={field}>
                <p className="text-xs uppercase tracking-[0.12em] text-gray-500">{label}</p>
                <p className="mt-1 font-semibold text-gray-900">{formatCoordinate(bounds?.[field])}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[24px] border border-[#e6ebe5] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Origine dato</p>
          <div className="mt-3 space-y-3 text-sm text-gray-700">
            <SummaryRow label="Source type" value={formatSummaryValue(summary?.source_type, "")} />
            <SummaryRow
              label="Track ID"
              value={formatSummaryValue(summary?.provider_track_id, "")}
              valueClassName="truncate font-semibold text-gray-900"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
