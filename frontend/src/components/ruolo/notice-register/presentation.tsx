import type { ReactNode } from "react";

export const NOTIFICATIONS = {
  da_verificare: "Da verificare", nessuna_evidenza: "Nessuna evidenza", invio_in_corso: "Invio in corso",
  tentativo_senza_notifica: "Tentativo senza notifica", perfezionata: "Perfezionata",
};
export const RECOVERIES = {
  da_verificare: "Da verificare", non_affidato_verificato: "Non affidato (verificato)",
  affidato: "Affidato", revocato: "Revocato", chiuso: "Chiuso",
};
const ANOMALIES: Record<string, string> = {
  posizioni_assenti: "Posizioni assenti", collegamenti_mancanti: "Collegamenti mancanti",
  collegamenti_discordanti: "Collegamenti discordanti", notifica_da_verificare: "Notifica da verificare",
  step_da_verificare: "STEP da verificare",
  esito_assente: "Esito della notifica assente", aventi_causa_presenti: "Aventi causa presenti",
  debitore_deceduto: "Debitore deceduto", debitore_assente: "Debitore assente", debitore_non_univoco: "Debitore non univoco",
  compiuta_giacenza_da_verificare: "Compiuta giacenza da verificare", distinta_assente: "Distinta di spedizione assente",
  mancato_recapito: "Mancato recapito", esito_precedente_alla_distinta: "Esito precedente alla distinta",
  esito_non_interpretabile: "Esito non interpretabile", invio_pec: "PEC indicata", pagamento_in_nota: "Pagamento indicato in nota",
  atto_annullato_o_sostituito: "Atto annullato o sostituito", ruolo_destinatario_assente: "Debitore o avente causa non indicato",
  contribuente_non_trovato: "Contribuente non trovato in GAIA", contribuente_non_univoco: "Più contribuenti con lo stesso codice fiscale",
  codice_fiscale_assente_o_non_valido: "Codice fiscale assente o non valido", riferimento_annuale_in_piu_documenti: "Avviso presente in più documenti",
  riferimenti_discordanti_fra_righe: "Avvisi diversi fra le righe dell'atto", totale_non_coerente: "Totale non coerente", totale_assente: "Totale assente",
  atto_non_trovato: "Atto non trovato nel registro", destinatario_diverso_dall_atto: "Destinatario diverso dall'atto",
  raccomandata_gia_registrata: "Raccomandata già registrata", raccomandata_non_trovata: "Raccomandata non trovata nelle distinte",
  destinatario_diverso_dalla_raccomandata: "Nominativo diverso dalla raccomandata", raccomandata_senza_numero: "Raccomandata senza numero",
  numero_atto_normalizzato: "Numero di atto completato con lo zero", piu_pdf_per_atto: "Più PDF per lo stesso atto",
  piu_cartoline_per_raccomandata: "Più cartoline per la stessa raccomandata", cartolina_di_altri_invii: "Cartoline di altri invii",
  numero_segnaposto: "Numero segnaposto", numero_non_standard: "Numero non standard", senza_numero: "Senza numero",
};
const YEAR_ANOMALIES: [RegExp, string][] = [
  [/^avviso_(\d{4})_non_presente$/, "Avviso $1 non presente in GAIA"],
  [/^avviso_(\d{4})_altro_codice_fiscale$/, "Avviso $1 intestato a un altro codice fiscale"],
  [/^riferimento_(\d{4})_non_valido$/, "Riferimento $1 non valido"],
];
export function anomalyLabel(key: string) {
  return ANOMALIES[key] ?? YEAR_ANOMALIES.reduce((text, [pattern, label]) => text.replace(pattern, label), key);
}
export const inputClass = "w-full rounded-xl border border-[#d8dfd3] bg-white px-3 py-2 text-sm text-gray-900";
export const panelClass = "min-w-0 rounded-2xl border border-[#d8dfd3] bg-white p-4 sm:p-6";

export function AnomalyLabels({ values }: { values: string[] }) {
  return <ul className="flex flex-wrap gap-2">{values.map((key) => <li key={key} className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">{anomalyLabel(key)}</li>)}</ul>;
}

export function ReadState({ loading, error }: { loading: boolean; error?: string }) {
  if (loading) return <p role="status">Caricamento registro...</p>;
  if (error) return <p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-800">{error}</p>;
  return null;
}

export function Pagination({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (page: number) => void }) {
  return <nav aria-label="Paginazione" className="flex flex-wrap items-center gap-3 py-3 text-sm">
    <button className="btn-secondary" disabled={page === 1} onClick={() => onPage(page - 1)}>Precedente</button>
    <span>Pagina {page} | {total} risultati</span>
    <button className="btn-secondary" disabled={page * pageSize >= total} onClick={() => onPage(page + 1)}>Successiva</button>
  </nav>;
}

export function JsonDetails({ title, value }: { title: string; value: unknown }) {
  return <details className="min-w-0 rounded-xl bg-[#f7faf7] p-3"><summary className="cursor-pointer text-sm font-medium">{title}</summary>
    <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(value, null, 2)}</pre>
  </details>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium text-gray-700">{label}{children}</label>;
}
