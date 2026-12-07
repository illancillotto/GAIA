import Link from "next/link";

import { cn } from "@/lib/cn";
import type { RuoloStatsByAnnoResponse } from "@/types/ruolo";

export const CAPACITAS_COMPARISON_TITLE = "Calcolo e scostamenti";

const TABS = [
  { key: "calcolo", label: "Calcolo per soggetto", href: "/ruolo/calcolo-gaia" },
  { key: "scostamenti", label: "Scostamenti da verificare", href: "/ruolo/controlli-capacitas" },
] as const;

const GUIDE = [
  ["Ruolo inCASS", "Importi del partitario del ruolo pubblicato: è la sorgente ufficiale, non il file Excel Capacitas."],
  ["Calcolo GAIA", "Importi ricalcolati sulle righe Capacitas attive da imponibile, aliquota 0648 e aliquota 0985."],
  ["Excel Capacitas", "Importi 0648 e 0985 presenti nel file Excel importato nel batch attivo."],
  ["Che cosa confrontiamo", "Solo 0648 e 0985. Il 0668 è informativo e non entra nel confronto."],
  ["Chiave del confronto", "Codice fiscale o partita IVA normalizzati. Le posizioni senza identificativo utile non si confrontano in automatico."],
  ["Priorita ruolo", "GAIA ed Excel sono coerenti: controlla prima avviso, partitario, pubblicazione o raccolta inCASS."],
  ["Priorita GAIA", "Il ruolo è più vicino all'Excel che al ricalcolo: controlla imponibile, ettari, coltura, aliquote e anomalie di riga."],
  ["Priorita Excel", "Ruolo e GAIA convergono, l'Excel no: controlla import Excel, batch attivo e storico acquisito."],
] as const;

/** Anno richiesto con `?anno=`, se disponibile; altrimenti il più recente. */
export function resolveCapacitasAnno(items: RuoloStatsByAnnoResponse[]): number | null {
  const years = items.map((item) => item.anno_tributario);
  const requested = Number(new URLSearchParams(window.location.search).get("anno"));
  if (years.includes(requested)) return requested;
  return years.length > 0 ? Math.max(...years) : null;
}

type ComparisonTabsProps = { active: (typeof TABS)[number]["key"]; anno: number | null };

export function RuoloCapacitasTabs({ active, anno }: ComparisonTabsProps) {
  const query = anno == null ? "" : `?anno=${anno}`;
  return (
    <nav aria-label="Sezioni calcolo e scostamenti" className="flex flex-wrap gap-2 rounded-2xl border border-gray-100 bg-white p-2 shadow-sm">
      {TABS.map(({ key, label, href }) => (
        <Link
          key={key}
          href={`${href}${query}`}
          aria-current={key === active ? "page" : undefined}
          className={cn(
            "rounded-xl px-4 py-2 text-sm font-medium transition",
            key === active ? "bg-[#EAF3E8] text-[#1D4E35]" : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function RuoloCapacitasGuide() {
  return (
    <details className="rounded-[22px] border border-[#d8dfd3] bg-white p-4 shadow-sm">
      <summary className="cursor-pointer text-sm font-semibold text-[#1D4E35]">Come leggere il confronto</summary>
      <dl className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {GUIDE.map(([term, text]) => (
          <div key={term}>
            <dt className="text-sm font-semibold text-gray-900">{term}</dt>
            <dd className="mt-1 text-sm text-gray-600">{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
