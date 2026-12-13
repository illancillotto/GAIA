import { formatLandCropArea, formatLandCropEuro } from "@/components/utenze/utenze-terreni-colture-parts";
import type { RuoloSubjectLandCropsResponse } from "@/types/ruolo";

export function UtenzeTerreniColtureCropsCard({ summary }: { summary: RuoloSubjectLandCropsResponse }) {
  return (
    <article className="rounded-[24px] border border-[#e6ebe5] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">Colture principali</p>
          <p className="mt-1 text-xs text-gray-500">Superfici e importi aggregati dalle particelle a ruolo.</p>
        </div>
        <span className="rounded-full bg-[#eef3ec] px-3 py-1 text-xs font-semibold text-[#1D4E35]">{summary.colture.length} colture</span>
      </div>
      <div className="mt-4 space-y-3">
        {summary.colture.slice(0, 6).map((crop) => (
          <div key={crop.coltura} className="rounded-2xl border border-gray-100 bg-[linear-gradient(180deg,#ffffff,#fbfcfa)] px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-gray-900">{crop.coltura}</p>
                <p className="mt-1 text-xs text-gray-500">{crop.particelle_count} particelle · {crop.comune.join(", ")}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-gray-900">{formatLandCropArea(crop.sup_irrigata_ha)}</p>
                <p className="mt-1 text-xs text-gray-500">{formatLandCropEuro(crop.importo_totale_euro)}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}
