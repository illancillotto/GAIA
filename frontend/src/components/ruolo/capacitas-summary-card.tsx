"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { getRuoloCapacitasCheck } from "@/lib/ruolo-api";
import type { RuoloCapacitasCheckResponse } from "@/types/ruolo";

type Summary = RuoloCapacitasCheckResponse["summary"];
type CardState = { status: "loading" } | { status: "error" } | { status: "ready"; summary: Summary };

const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
const integer = new Intl.NumberFormat("it-IT");

function SummaryValues({ state }: { state: CardState }) {
  if (state.status === "loading") return <p role="status" className="text-sm text-gray-500">Controllo in caricamento...</p>;
  if (state.status === "error") return <p role="alert" className="text-sm text-red-700">Controllo non disponibile.</p>;
  return (
    <dl className="flex flex-wrap gap-8">
      <div>
        <dt className="text-xs uppercase tracking-[0.16em] text-gray-500">Delta ruolo / GAIA</dt>
        <dd className="mt-1 text-lg font-semibold text-gray-900">{euro.format(state.summary.delta_totale_confrontabile)}</dd>
      </div>
      <div>
        <dt className="text-xs uppercase tracking-[0.16em] text-gray-500">Posizioni da verificare</dt>
        <dd className="mt-1 text-lg font-semibold text-gray-900">{integer.format(state.summary.mismatch_positions)}</dd>
      </div>
    </dl>
  );
}

export function RuoloCapacitasSummaryCard({ token, anno }: { token: string; anno: number }) {
  const [state, setState] = useState<CardState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    getRuoloCapacitasCheck(token, anno, 0.01, 1)
      .then(({ summary }) => active && setState({ status: "ready", summary }))
      .catch(() => active && setState({ status: "error" }));
    return () => {
      active = false;
    };
  }, [token, anno]);

  return (
    <section
      aria-label="Scostamenti Capacitas"
      className="flex flex-wrap items-center justify-between gap-6 rounded-[28px] border border-amber-200 bg-white p-6 shadow-panel"
    >
      <div>
        <p className="text-lg font-semibold text-gray-900">Scostamenti Capacitas {anno}</p>
        <p className="mt-1 text-sm text-gray-600">Confronto sui tributi 0648 e 0985.</p>
      </div>
      <SummaryValues state={state} />
      <Link href={`/ruolo/controlli-capacitas?anno=${anno}`} className="btn-secondary">Verifica gli scostamenti</Link>
    </section>
  );
}
