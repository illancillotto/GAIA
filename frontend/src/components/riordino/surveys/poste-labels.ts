const STATUS: Record<string, string> = {
  address_pending: "Indirizzo da controllare",
  address_review: "Indirizzo da correggere",
  address_ok: "Pronta per la bozza",
  draft_creating: "Bozza in creazione",
  draft_created: "Bozza in lavorazione su Poste",
  draft_priced: "Pronta per INVIA",
  draft_uncertain: "Bozza da controllare su Poste",
  draft_error: "Bozza non riuscita",
  draft_missing: "Bozza scaduta o eliminata",
  cancel_requested: "Bozza da eliminare su Poste",
  cancelled: "Annullata",
  sent: "Spedita",
};
const JOBS: Record<string, string> = {
  poste_dispatch_addresses: "controllo degli indirizzi",
  poste_dispatch_drafts: "creazione delle bozze",
  poste_dispatch_reconcile: "aggiornamento da Poste",
  poste_dispatch_delete: "eliminazione delle bozze annullate",
};

export function letterStatus(status: string): string {
  return STATUS[status] ?? status;
}

export function jobLabel(mode: string): string {
  return JOBS[mode] ?? mode;
}

export function letterCounts(counts: Record<string, number>): string {
  return Object.entries(counts).map(([status, count]) => `${letterStatus(status)}: ${count}`).join(" · ") || "Nessuna lettera";
}

export function euro(value: number): string {
  return value.toLocaleString("it-IT", { style: "currency", currency: "EUR" });
}
