import type { GpsTrackPoint } from "@/components/operazioni/gps-track-map";

export function formatCoordinate(value: number | null | undefined) {
  if (value == null) {
    return "—";
  }
  return value.toFixed(6);
}

export function formatTimestamp(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString("it-IT") : "Timestamp non disponibile";
}

export function GpsTrackTimeline({ points }: { points: GpsTrackPoint[] }) {
  const samplePoints =
    points.length <= 12 ? points : [...points.slice(0, 6), ...points.slice(Math.max(points.length - 6, 6))];

  return (
    <div className="rounded-[24px] border border-[#e6ebe5] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Timeline punti</p>
      <div className="mt-3 space-y-3">
        {samplePoints.length > 0 ? (
          samplePoints.map((point, index) => (
            <div key={`${point.latitude}-${point.longitude}-${point.timestamp ?? index}`} className="rounded-xl border border-[#edf1eb] bg-[#fcfdfb] px-3 py-3 text-sm text-gray-700">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-gray-900">Punto {index + 1}</p>
                  <p className="mt-1">
                    {formatCoordinate(point.latitude)} / {formatCoordinate(point.longitude)}
                  </p>
                </div>
                <span className="rounded-full bg-[#eef4ef] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4f6a55]">
                  {index === 0 ? "Start" : index === samplePoints.length - 1 ? "End" : "Track"}
                </span>
              </div>
              <p className="mt-2 text-xs text-gray-500">{formatTimestamp(point.timestamp)}</p>
            </div>
          ))
        ) : (
          <p className="text-sm text-gray-500">Nessun punto disponibile nel viewer GPS.</p>
        )}
        {points.length > samplePoints.length ? (
          <p className="text-xs text-gray-500">
            Timeline campionata: {samplePoints.length} punti mostrati su {points.length} disponibili.
          </p>
        ) : null}
      </div>
    </div>
  );
}
