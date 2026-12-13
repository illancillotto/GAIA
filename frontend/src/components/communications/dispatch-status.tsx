import type { Channel } from "@/types/communications";

const states: Record<string, { label: string; tone?: string }> = {
  draft: { label: "Bozza" },
  ready: { label: "Dati verificati" },
  approved: { label: "Approvata" },
  queued: { label: "In coda", tone: "bg-sky-100 text-sky-900" },
  sending: { label: "Invio in corso", tone: "bg-sky-100 text-sky-900" },
  submitted: { label: "già inviata · trasmessa al gestore", tone: "bg-emerald-100 text-emerald-900" },
  accepted: { label: "accettata dal gestore", tone: "bg-emerald-100 text-emerald-900" },
  delivered: { label: "consegnata", tone: "bg-emerald-100 text-emerald-900" },
  not_delivered: { label: "non consegnata", tone: "bg-rose-100 text-rose-900" },
  uncertain: { label: "Esito invio da verificare", tone: "bg-amber-100 text-amber-900" },
  failed: { label: "Invio fallito", tone: "bg-rose-100 text-rose-900" },
  cancelled: { label: "Annullata" },
};

const channelStates = new Set(["submitted", "accepted", "delivered", "not_delivered"]);

export function DispatchStatus({ channel, state }: { channel: Channel; state?: string | null }) {
  if (!state) return <span className="block">Nessun invio</span>;
  const { label, tone } = states[state] ?? { label: state };
  const prefix = channelStates.has(state) ? (channel === "pec" ? "PEC " : "Email ") : "";
  const labelForChannel = state === "submitted" && channel === "pec" ? "già inviata · in attesa di ricevute" : label;
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tone ?? "bg-slate-100 text-slate-700"}`}>{prefix}{labelForChannel}</span>;
}
