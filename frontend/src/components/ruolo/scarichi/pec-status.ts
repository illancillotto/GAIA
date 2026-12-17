import type { DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";

/** What the operator reads about the sending of one final notice, and whether the PEC can be written now. */
export type PecStatus = { label: string; tone: string; detail?: string; writable: boolean; sent: boolean };

const OPEN = new Set(["draft", "ready", "approved"]);
const SENT: Record<string, [string, string]> = {
  queued: ["PEC in coda", "bg-sky-100 text-sky-900"], sending: ["PEC in invio", "bg-sky-100 text-sky-900"],
  submitted: ["PEC inviata, in attesa di ricevute", "bg-sky-100 text-sky-900"], accepted: ["PEC accettata, in attesa di consegna", "bg-sky-100 text-sky-900"],
  delivered: ["PEC consegnata", "bg-emerald-100 text-emerald-900"], not_delivered: ["PEC non consegnata", "bg-rose-100 text-rose-800"],
  uncertain: ["Esito da verificare", "bg-amber-100 text-amber-900"],
};
const HINTS: Record<string, string> = { not_delivered: "Correggi la PEC nella scheda Utenze, poi scegli «Usa PEC Utenze»: la PEC si potrà scrivere di nuovo." };
const AMBER = "bg-amber-100 text-amber-900";

const todo = (label: string, tone: string, detail?: string): PecStatus => ({ label, tone, detail, writable: true, sent: false });
const stopped = (label: string, detail?: string): PecStatus => ({ label, tone: AMBER, detail, writable: false, sent: false });

/** A PEC that came back waits for another address; with one, it can be written again. */
function messageStatus(state: string, rewritable: boolean): PecStatus {
  const [label, tone] = SENT[state] ?? [state, AMBER];
  if (rewritable) return todo(label, tone, "L'indirizzo è stato corretto: scrivi la PEC a quello nuovo.");
  return { label, tone, detail: HINTS[state], writable: false, sent: true };
}

/** A PEC that came back may be replaced by a registered letter: from then on that one counts. */
const refused = (row: DispatchRow) => row.message?.state === "not_delivered";
const posted = (status: string): PecStatus => (status === "sent"
  ? { label: "Raccomandata inviata", tone: "bg-emerald-100 text-emerald-900", writable: false, sent: true }
  : stopped("Raccomandata in preparazione", "Si controlla e si invia da Posta Online."));

/** The PEC of who receives the notice: a notice addressed to a holder never goes to the taxpayer's. */
export const addresseePec = ({ recipient_name: holder, review }: ScarichiNotice) => (holder ? review?.recipient_pec : review?.pec) ?? null;

export function pecStatus(notice: ScarichiNotice, row: DispatchRow | undefined): PecStatus {
  if (!row) return stopped("Stato non disponibile");
  if (row.poste && refused(row)) return posted(row.poste);
  if (row.message && !OPEN.has(row.message.state) && row.message.state !== "failed") return messageStatus(row.message.state, Boolean(row.rewritable));
  if (row.poste) return posted(row.poste);
  if (notice.replaced_at) return stopped("Sostituito dalle copie", "Partono le copie intestate ai destinatari.");
  if (row.blocker) return stopped(addresseePec(notice) ? "PEC da decidere" : "Da raccomandata", row.blocker);
  if (row.message?.state === "failed") return todo("Invio non riuscito", "bg-rose-100 text-rose-800", "La PEC va riscritta e inviata di nuovo.");
  if (row.message) return todo("PEC scritta, da inviare", "bg-sky-100 text-sky-900");
  if (!notice.protocol_reference) return todo("Manca il protocollo", AMBER);
  return todo("Pronto", "bg-slate-100 text-slate-700");
}

/** Additional PECs still to write: none yet, or the last one failed. */
export function extrasToWrite(row: DispatchRow | undefined): number {
  return (row?.extras ?? []).filter((extra) => !extra.message || extra.message.state === "failed").length;
}

/** «Altre PEC: 1 di 2 consegnate · 1 da scrivere», apart from the state of the notice. */
export function extrasSummary(row: DispatchRow | undefined): string | null {
  const extras = row?.extras ?? [];
  if (extras.length === 0) return null;
  const delivered = extras.filter((extra) => extra.message?.state === "delivered").length;
  const missing = extrasToWrite(row);
  return `Altre PEC: ${delivered} di ${extras.length} consegnate${missing ? ` · ${missing} da scrivere` : ""}`;
}

const UNSENT: Record<string, [string, string]> = {
  cancelled: ["Bozza annullata", "bg-slate-100 text-slate-700"], failed: ["Invio non riuscito", "bg-rose-100 text-rose-800"],
};

/** The state of one message in words and its colour, written or sent. */
export function messageBadge(state: string): [string, string] {
  if (OPEN.has(state)) return ["PEC scritta, da inviare", "bg-sky-100 text-sky-900"];
  return SENT[state] ?? UNSENT[state] ?? [state, AMBER];
}

/** It left GAIA: from then on there may be receipts. */
export const hasLeft = (state: string) => state in SENT;

export const messageLabel = (state: string) => messageBadge(state)[0];
