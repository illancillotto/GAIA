import { request } from "@/lib/api";
import type { Situation } from "@/types/ruolo-morosi";

export const SITUATIONS: Record<Situation, string> = {
  senza_atto: "Senza atto",
  notifica_da_verificare: "Notifica da verificare",
  notificato: "Notificato",
  affidato_step: "Affidato STEP",
};
const COLORS: Record<Situation, string> = {
  senza_atto: "bg-rose-50 text-rose-800",
  notifica_da_verificare: "bg-amber-50 text-amber-900",
  notificato: "bg-emerald-50 text-emerald-900",
  affidato_step: "bg-sky-50 text-sky-900",
};

export function readDebtors<T>(token: string, path: string): Promise<T> {
  return request<T>(`/ruolo/morosi${path}`, { headers: { Authorization: `Bearer ${token}` } });
}

/** A plain date stays on its own day; a timestamp is shown on the local day. */
export function day(value: string | null): string {
  if (value === null) return "—";
  return new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString("it-IT");
}

export function Badge({ text, color = "bg-slate-100 text-slate-700" }: { text: string; color?: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium ${color}`}>{text}</span>;
}

export function SituationBadge({ situation, count }: { situation: Situation; count?: number }) {
  const label = SITUATIONS[situation];
  return <Badge color={COLORS[situation]} text={count === undefined ? label : `${label}: ${count}`} />;
}
