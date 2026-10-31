import type { ReactNode } from "react";

import type { FuelTopItem } from "./consumption-explorer-sections";

/*
 * Nota storica rettifiche PAIROFF Q8.
 * Il 27/04/2026 sono state rimosse 518 righe (259 coppie neg+pos) marcate
 * N.Fatt.="PAIROFF" importate da file Excel Q8 dei trimestri 2025–Q1 2026.
 * Queste righe erano rettifiche inter-periodo di prezzo: ogni coppia aveva
 * effetto netto zero sui litri e sui costi (confermato: delta = 0,00 L e 0,00 €).
 * L'import è stato corretto per ignorare i PAIROFF dai file futuri.
 */
export function FuelPairoffNote() {
  return (
    <div className="rounded-[20px] border border-[#d9dfd6] bg-[#f7f9f6] px-4 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#5f6d61]">
            Nota — Rettifiche PAIROFF Q8 rimosse il 27/04/2026
          </p>
          <p className="mt-1 text-xs leading-5 text-gray-600">
            Eliminati 518 fuel log (259 coppie negativo/positivo, periodo feb&nbsp;2025 – gen&nbsp;2026)
            prodotti dal sistema Q8 come rettifiche di prezzo inter-trimestre (<em>N.&nbsp;Fatt.&nbsp;= PAIROFF</em>).
            Ogni coppia aveva effetto netto zero su litri e costi — i totali non sono variati.
            L&apos;import è stato aggiornato: i PAIROFF vengono ora ignorati automaticamente.
          </p>
        </div>
        <div className="shrink-0 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-base font-semibold text-gray-800">518</p>
            <p className="text-[10px] text-gray-500">righe rimosse</p>
          </div>
          <div>
            <p className="text-base font-semibold text-gray-800">259</p>
            <p className="text-[10px] text-gray-500">coppie PAIROFF</p>
          </div>
          <div>
            <p className="text-base font-semibold text-[#1D4E35]">0,00 L</p>
            <p className="text-[10px] text-gray-500">delta netto</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// Storni card: the three cards share the same shape, only label, value and caption differ.
export function StornoCard({ label, value, caption }: { label: string; value: ReactNode; caption: string }) {
  return (
    <div className="rounded-[20px] border border-amber-200 bg-amber-50 px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-700">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold text-amber-900">{value}</p>
      <p className="mt-0.5 text-xs text-amber-700">{caption}</p>
    </div>
  );
}

// Footnote of the vehicle/operator explorers, shown when some row has no km in the period.
export function MissingKmNote({ rows, children }: { rows: FuelTopItem[]; children: ReactNode }) {
  if (!rows.some((row) => row.total_km == null)) return null;
  return <p className="mt-2 text-xs text-gray-400">{children}</p>;
}
