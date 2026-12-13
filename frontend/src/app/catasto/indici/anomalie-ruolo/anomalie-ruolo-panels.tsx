import type { Dispatch, SetStateAction } from "react";

import type { AnomalieRuoloData } from "@/app/catasto/indici/anomalie-ruolo/use-anomalie-ruolo-data";
import type { CatDistretto, CatIndiceRuoloExcludedParticella } from "@/types/catasto";

export const REASON_OPTIONS = [
  { key: "all", label: "Tutte" },
  { key: "senza_distretto", label: "Particelle correnti senza distretto" },
  { key: "swapped_arborea_terralba", label: "Swap Arborea/Terralba" },
  { key: "non_collegata", label: "Ruolo non collegato" },
  { key: "catasto_non_corrente_o_assente", label: "Aggancio non corrente" },
] as const;

export function formatInteger(value: number): string {
  return new Intl.NumberFormat("it-IT").format(value);
}

function formatEuro(value: string): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(value));
}

function formatHa(value: string): string {
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(value));
}

type AnomalieRuoloCasesSectionProps = {
  data: AnomalieRuoloData;
  filteredRows: CatIndiceRuoloExcludedParticella[];
  selected: CatIndiceRuoloExcludedParticella | null;
};

export function AnomalieRuoloCasesSection({ data, filteredRows, selected }: AnomalieRuoloCasesSectionProps) {
  return (
    <section className="rounded-[2rem] border border-[#d7e4da] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">Casi da lavorare</h2>
          <p className="text-sm text-slate-500">{formatInteger(filteredRows.length)} casi filtrati</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className="rounded-full border border-[#d7e4da] px-4 py-2 text-sm"
            placeholder="Cerca comune, avviso, soggetto..."
            value={data.query}
            onChange={(event) => data.setQuery(event.target.value)}
          />
          <select className="rounded-full border border-[#d7e4da] px-4 py-2 text-sm" value={data.reasonFilter} onChange={(event) => data.setReasonFilter(event.target.value)}>
            {REASON_OPTIONS.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {data.isLoading ? (
        <p className="mt-5 rounded-3xl border border-dashed border-[#d7e4da] bg-[#f7fbf8] px-5 py-10 text-center text-sm text-slate-500">
          Caricamento anomalie ruolo...
        </p>
      ) : (
        <div className="mt-5 max-h-[640px] overflow-auto rounded-3xl border border-[#d7e4da]">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="sticky top-0 bg-[#f7fbf8] text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5f7d68]">
              <tr>
                <th className="px-3 py-3">Motivo</th>
                <th className="px-3 py-3">Chiave</th>
                <th className="px-3 py-3 text-right">Ha</th>
                <th className="px-3 py-3 text-right">Importo</th>
                <th className="px-3 py-3">Avviso</th>
                <th className="px-3 py-3">Soggetto</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const isSelected = selected?.key === row.key;
                return (
                  <tr
                    key={row.key}
                    className={`cursor-pointer border-t border-[#eef4ef] ${isSelected ? "bg-[#eef6f0]" : "bg-white hover:bg-[#fbfdfb]"}`}
                    onClick={() => {
                      data.setSelectedKey(row.key);
                      data.setMessage(null);
                      data.setError(null);
                    }}
                  >
                    <td className="px-3 py-2.5">
                      <span className="rounded-full bg-[#fff8e9] px-2.5 py-1 text-[11px] font-semibold text-[#8a4f00]">{row.reason_label}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-700">
                      {row.comune_nome ?? "—"} · F{row.foglio} · P{row.particella} · S{row.subalterno || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatHa(row.superficie_irrigata_ha)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#1d4e35]">{formatEuro(row.importo_ruolo)}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{row.avvisi[0] ?? "—"}</td>
                    <td className="max-w-[280px] truncate px-3 py-2.5 text-xs text-slate-600">{row.nominativi[0] ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DetailField({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-[#f7fbf8] p-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={className}>{children}</dd>
    </div>
  );
}

type AnomalieRuoloDetailPanelProps = {
  error: string | null;
  selected: CatIndiceRuoloExcludedParticella | null;
  selectedWorkflow: { title: string; description: string; tone: string } | null;
  fixableSelected: boolean;
  distrettoId: string;
  setDistrettoId: Dispatch<SetStateAction<string>>;
  distretti: CatDistretto[];
  note: string;
  setNote: Dispatch<SetStateAction<string>>;
  isSaving: boolean;
  assignDistretto: () => Promise<void>;
  message: string | null;
};

export function AnomalieRuoloDetailPanel({
  error,
  selected,
  selectedWorkflow,
  fixableSelected,
  distrettoId,
  setDistrettoId,
  distretti,
  note,
  setNote,
  isSaving,
  assignDistretto,
  message,
}: AnomalieRuoloDetailPanelProps) {
  return (
    <aside className="rounded-[2rem] border border-[#d7e4da] bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-950">Dettaglio e azioni</h2>
      {error ? <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
      {selected && selectedWorkflow ? (
        <div className="mt-4 space-y-4">
          <div className={`rounded-3xl border p-4 ${selectedWorkflow.tone}`}>
            <p className="text-sm font-semibold">{selectedWorkflow.title}</p>
            <p className="mt-2 text-sm leading-6">{selectedWorkflow.description}</p>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <DetailField label="Comune" className="font-semibold text-slate-900">{selected.comune_nome ?? "—"}</DetailField>
            <DetailField label="Foglio / particella / sub" className="font-mono font-semibold text-slate-900">{selected.foglio} / {selected.particella} / {selected.subalterno || "—"}</DetailField>
            <DetailField label="ID cat_particella" className="break-all font-mono text-xs text-slate-900">{selected.cat_particella_id ?? "Assente"}</DetailField>
            <DetailField label="Distretto catasto" className="font-semibold text-slate-900">{selected.catasto_num_distretto ?? "Mancante"}</DetailField>
          </dl>

          {fixableSelected ? (
            <div className="rounded-3xl border border-[#d7e4da] bg-[#fbfdfb] p-4">
              <p className="text-sm font-semibold text-slate-900">Assegna distretto verificato</p>
              <label className="mt-3 block text-xs font-semibold uppercase tracking-[0.14em] text-[#5f7d68]">
                Distretto
                <select className="mt-1 w-full rounded-2xl border border-[#d7e4da] px-3 py-2 text-sm normal-case tracking-normal" value={distrettoId} onChange={(event) => setDistrettoId(event.target.value)}>
                  <option value="">Seleziona distretto...</option>
                  {distretti.map((distretto) => (
                    <option key={distretto.id} value={distretto.id}>
                      {distretto.num_distretto} · {distretto.nome_distretto ?? "Distretto"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-3 block text-xs font-semibold uppercase tracking-[0.14em] text-[#5f7d68]">
                Nota operatore
                <textarea className="mt-1 min-h-20 w-full rounded-2xl border border-[#d7e4da] px-3 py-2 text-sm normal-case tracking-normal" value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              <button
                type="button"
                className="mt-3 rounded-full bg-[#1d4e35] px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                disabled={isSaving}
                onClick={() => void assignDistretto()}
              >
                {isSaving ? "Salvataggio..." : "Salva distretto"}
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#d7e4da] bg-[#f7fbf8] p-4 text-sm leading-6 text-slate-600">
              Questa anomalia non è correggibile con assegnazione diretta del distretto. Usa la chiave catastale e l&apos;avviso per verificare
              storico AdE, eventuale particella originata o necessità di nuovo aggancio.
            </div>
          )}

          {message ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</div> : null}
        </div>
      ) : (
        <p className="mt-4 rounded-3xl border border-dashed border-[#d7e4da] bg-[#f7fbf8] px-5 py-10 text-center text-sm text-slate-500">
          Seleziona un caso dall&apos;elenco.
        </p>
      )}
    </aside>
  );
}
