"use client";

import { useEffect, useState } from "react";

import { ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { listStepAbsent } from "@/lib/api";
import type { StepContribuenteRow } from "@/types/step";

import { formatDay, formatEuro } from "./step-format";

type PanelProps = { token: string; onError: (message: string) => void };

export function StepAbsentPanel({ token, onError }: PanelProps) {
  const [rows, setRows] = useState<StepContribuenteRow[]>([]);

  useEffect(() => {
    listStepAbsent(token)
      .then(setRows)
      .catch((error: unknown) => onError(error instanceof Error ? error.message : "Errore caricamento assenti STEP"));
  }, [token, onError]);

  if (rows.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-[24px] border border-[#d9dfd6] bg-white shadow-sm">
      <ElaborazionePanelHeader badge="Storico" title={`Non più su STEP (${rows.length})`} description="Usciti dall'elenco STEP, che non indica il motivo. Gli importi sono gli ultimi letti e non entrano nel residuo totale." />
      <ul className="divide-y divide-gray-100 px-6 py-3 text-sm">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap justify-between gap-3 py-2">
            <span>
              {row.denominazione ?? row.codice_fiscale} · {row.codice_fiscale}
            </span>
            <span className="text-gray-600">
              assente dal {formatDay(row.missing_since)} · ultimo residuo {formatEuro(row.residuo)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
