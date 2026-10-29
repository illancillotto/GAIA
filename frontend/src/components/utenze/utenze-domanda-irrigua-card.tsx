import { formatDateTime } from "@/lib/presentation";
import type { CatDomandaIrrigua, CatDomandaIrriguaParticella } from "@/types/catasto";

// Card of a single domanda irrigua in the Utenze "Domande irrigue" section: header with
// status, totals and the first particella rows. Depends only on the domanda.

export function parseDomandaDecimal(value: string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatDomandaArea(value: string | number | null | undefined): string {
  const parsed = typeof value === "number" ? value : parseDomandaDecimal(value);
  if (parsed == null) return "-";
  return `${parsed.toLocaleString("it-IT", { maximumFractionDigits: 2 })} mq`;
}

export function formatDomandaMoney(value: string | null | undefined): string {
  const parsed = parseDomandaDecimal(value);
  if (parsed == null) return "-";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(parsed);
}

export function domandaStatusClassName(status: string | null): string {
  const normalized = (status ?? "").toLowerCase();
  if (normalized.includes("apert") || normalized.includes("aggiornat")) return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (normalized.includes("rettificat")) return "bg-amber-50 text-amber-700 ring-amber-200";
  if (normalized.includes("annull") || normalized.includes("chius")) return "bg-slate-50 text-slate-600 ring-slate-200";
  return "bg-sky-50 text-sky-700 ring-sky-200";
}

export function domandaActivityDate(domanda: CatDomandaIrrigua): string | null {
  return domanda.data_agg ?? domanda.data_rett ?? domanda.data_ins;
}

export function detailKey(detail: CatDomandaIrriguaParticella): string {
  return [detail.foglio || "-", detail.particella || "-", detail.sub || "-"].join("/");
}

function joinContextParts(parts: (string | null)[]): string {
  return parts.filter(Boolean).join(" / ") || "-";
}

export function contextLabel(domanda: CatDomandaIrrigua): string {
  return joinContextParts([domanda.cco, domanda.com, domanda.pvc, domanda.fra, domanda.ccs]);
}

export function DomandaIrriguaCard({ domanda }: { domanda: CatDomandaIrrigua }) {
  return (
    <article className="overflow-hidden rounded-[24px] border border-[#e4ebe2] bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-[#edf1eb] bg-[#fbfcfa] p-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#eef3ec] px-3 py-1 text-xs font-semibold text-[#1D4E35]">{domanda.anno}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${domandaStatusClassName(domanda.stato)}`}>
              {domanda.stato || "Stato non indicato"}
            </span>
            {domanda.autorinnovo ? <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">Autorinnovo</span> : null}
          </div>
          <h3 className="mt-3 text-lg font-semibold text-gray-950">Domanda {domanda.domanda_numero || domanda.external_id || domanda.id}</h3>
          <p className="mt-1 text-sm text-gray-500">
            {domanda.tipo || "Tipo non indicato"} / {domanda.comune || "Comune non indicato"} / Contesto {contextLabel(domanda)}
          </p>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-3 lg:min-w-[420px]">
          {[
            ["Sup. irrigata", formatDomandaArea(domanda.tot_sup_irr_mq)],
            ["Ruolo irr.", formatDomandaMoney(domanda.ruolo_irr)],
            ["Aggiornata", formatDateTime(domandaActivityDate(domanda))],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-gray-100 bg-white px-3 py-2">
              <p className="text-xs uppercase tracking-widest text-gray-400">{label}</p>
              <p className="mt-1 font-semibold text-gray-900">{value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-100 text-sm">
          <thead className="bg-white text-left text-xs uppercase tracking-wider text-gray-400">
            <tr>
              {["Particella", "Coltura", "Sup. catastale", "Sup. irrigata", "Ruolo irr.", "Contesto riga"].map((label) => (
                <th key={label} className="px-4 py-3">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {domanda.particelle.length === 0 ? (
              <tr>
                <td className="px-4 py-4 text-sm text-gray-500" colSpan={6}>
                  Nessun dettaglio particella importato per questa domanda.
                </td>
              </tr>
            ) : (
              domanda.particelle.slice(0, 8).map((detail) => (
                <tr key={detail.id} className="align-top">
                  <td className="px-4 py-3 font-medium text-gray-900">{detailKey(detail)}</td>
                  <td className="px-4 py-3 text-gray-700">{detail.coltura || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">{formatDomandaArea(detail.sup_cat_mq)}</td>
                  <td className="px-4 py-3 text-gray-700">{formatDomandaArea(detail.sup_irr_mq)}</td>
                  <td className="px-4 py-3 text-gray-700">{formatDomandaMoney(detail.ruolo_irr)}</td>
                  <td className="px-4 py-3 text-gray-500">
                    {joinContextParts([detail.part_cco, detail.part_com, detail.part_pvc, detail.part_fra, detail.part_ccs])}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {domanda.particelle.length > 8 ? (
        <div className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">
          Mostrate 8 particelle su {domanda.particelle.length}. Usa il registro Catasto per il dettaglio completo.
        </div>
      ) : null}
    </article>
  );
}
