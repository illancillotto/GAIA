import type { RuoloTributiSummaryResponse } from "@/types/ruolo";

function euro(value: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

/** Riepilogo in una riga: prende il posto dei sette riquadri sopra l'elenco. */
export function TributiSummaryLine({ summary }: { summary: RuoloTributiSummaryResponse }) {
  const mail = summary.raccomandata_source_available
    ? `${summary.raccomandata_count} per raccomandata (${euro(summary.raccomandata_amount)})`
    : "raccomandate non ancora disponibili";
  return (
    <p className="text-sm text-gray-600" aria-label="Riepilogo avvisi">
      <span className="font-semibold text-gray-900">{summary.total_count} avvisi</span>
      {` per ${euro(summary.total_amount)}: `}
      <span className={summary.to_send_count > 0 ? "font-semibold text-amber-800" : undefined}>{summary.to_send_count} da inviare</span>
      {`, ${summary.sent_count} inviati, di cui ${summary.pec_count} via PEC (${euro(summary.pec_amount)}) e ${mail}.`}
      {summary.summary_partial ? (
        <span className="ml-1 text-amber-800">{`Conteggio parziale: analizzate ${summary.summary_scanned_count} righe su un limite di ${summary.summary_scan_limit}.`}</span>
      ) : null}
    </p>
  );
}
