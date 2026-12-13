"use client";

import { useResource } from "@/components/ruolo/crea-avviso/shared";
import { readPratiche } from "@/lib/ruolo-pratiche-api";
import type { Decimal, EsitoImport, MetodoInteressi, StatoPratica } from "@/types/ruolo-pratiche";

export { Card, ErrorNote, errorMessage, euro, Table, useDebounced, type Access } from "@/components/ruolo/crea-avviso/shared";
export { ReasonButton, useCommand, type Command } from "@/components/ruolo/scarichi/shared";

export const STATI: Record<StatoPratica, string> = { bozza: "Bozza", confermata: "Confermata", annullata: "Annullata" };

export const METODI: Record<MetodoInteressi, string> = {
  ufficio_tributi: "Ufficio tributi (Euribor 3M medio + spread)",
  regole_gaia: "Regole GAIA (tasso annuo del ruolo)",
};

export const ESITI: Record<EsitoImport, string> = {
  importata: "Importata", gia_presente: "Già presente", doppione: "Doppione nel registro",
  soggetto_mancante: "Contribuente non trovato", soggetto_ambiguo: "Più contribuenti possibili",
};

export function usePratiche<T>(token: string, path: string | null, revision = 0) {
  return useResource<T>(token, path, revision, readPratiche);
}

export function giorno(value: string | null | undefined): string {
  return value ? value.slice(0, 10).split("-").reverse().join("/") : "—";
}

/** A rate is a fraction: 0.02618 is shown as 2,618%. */
export function percento(value: Decimal | null): string {
  return value === null ? "—" : `${(Number(value) * 100).toLocaleString("it-IT", { maximumFractionDigits: 4 })}%`;
}

export function TextField({ label, value, onChange, type = "text", hint, disabled }: {
  label: string; value: string; onChange: (value: string) => void; type?: "text" | "date"; hint?: string; disabled?: boolean;
}) {
  return <label className="text-sm text-slate-700">
    {label}
    <input type={type} value={value} disabled={disabled} placeholder={hint} onChange={(event) => onChange(event.target.value)} className="form-control" />
  </label>;
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="inline-flex items-center gap-2 text-sm text-slate-700">
    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}
  </label>;
}
