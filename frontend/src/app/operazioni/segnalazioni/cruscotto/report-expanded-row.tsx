"use client";

import Link from "next/link";

import type { DashboardItem } from "./use-cruscotto-state";

export function formatDate(value: string | null): string {
  if (!value) {
    return "—";
  }
  return new Date(value).toLocaleString("it-IT");
}

type ReportExpandedRowProps = {
  item: DashboardItem;
  responsibles: string[];
};

export function ReportExpandedRow({ item, responsibles }: ReportExpandedRowProps) {
  return (
    <tr className="bg-[#fbfcfa]">
      <td colSpan={9} className="px-4 py-5">
        <div className="grid gap-5 lg:grid-cols-[1.05fr,0.95fr]">
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Note complete</p>
              <p className="mt-2 text-sm leading-6 text-gray-700">{item.description ?? "Nessuna nota disponibile."}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Responsabili</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {responsibles.length > 0 ? responsibles.map((name) => (
                  <span key={name} className="rounded-full border border-[#d9dfd6] bg-white px-3 py-1 text-xs">
                    {name}
                  </span>
                )) : <span className="text-sm text-gray-500">Nessun responsabile indicato.</span>}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Coordinate GPS</p>
              {item.latitude != null && item.longitude != null ? (
                <a
                  className="mt-2 inline-flex text-sm font-medium text-[#1D4E35] hover:underline"
                  href={`https://www.google.com/maps?q=${item.latitude},${item.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.latitude}, {item.longitude}
                </a>
              ) : (
                <p className="mt-2 text-sm text-gray-500">Coordinate non disponibili.</p>
              )}
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Timeline sotto-azioni</p>
            <div className="mt-3 space-y-3">
              {item.events.length > 0 ? item.events.map((event, index) => (
                <div key={`${item.id}-${event.event_type}-${index}`} className="rounded-2xl border border-[#e4e8e2] bg-white px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900">{event.event_type.replaceAll("_", " ")}</p>
                    <span className="text-xs text-gray-500">{formatDate(event.event_at)}</span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-gray-600">{event.note ?? "Nessuna nota associata."}</p>
                </div>
              )) : (
                <p className="text-sm text-gray-500">Nessuna sotto-azione registrata.</p>
              )}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href={`/operazioni/segnalazioni/${item.id}`} className="btn-secondary">
            Apri dettaglio segnalazione
          </Link>
          {item.case_id ? (
            <Link href={`/operazioni/pratiche/${item.case_id}`} className="btn-secondary">
              Apri pratica collegata
            </Link>
          ) : null}
        </div>
      </td>
    </tr>
  );
}
