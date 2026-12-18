import type { AdminMailbox, Filters, MailboxState } from "./types";

type Tone = "success" | "danger" | "warning" | "info" | "neutral";

export const EMPTY_FILTERS: Filters = {
  q: "", mailbox_id: "", direction: "", from_date: "", to_date: "", sender: "", recipient: "",
  subject: "", filename: "", with_attachments: false, receipts: false, trash: false,
};

/** Only what the operator set: empty fields are not filters. */
export function activeFilters(filters: Filters): Partial<Filters> {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) as Partial<Filters>;
}

export function searchPath(filters: Filters, page: number): string {
  const params = new URLSearchParams(Object.entries({ ...activeFilters(filters), page }).map(([key, value]) => [key, String(value)]));
  return `/messaggi?${params}`;
}

const DAY = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeZone: "Europe/Rome" });
const MOMENT = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" });
const ISO_DAY = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Europe/Rome" });

export function day(value: string): string {
  return DAY.format(new Date(value));
}

export function moment(value: string): string {
  return MOMENT.format(new Date(value));
}

/** The date fields' format, some days back from today in Italy. */
export function daysAgo(days: number): string {
  return ISO_DAY.format(new Date(Date.now() - days * 86_400_000));
}

export function bytes(value: number): string {
  const units = ["byte", "KB", "MB", "GB"];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString("it-IT", { maximumFractionDigits: unit > 1 ? 1 : 0 })} ${units[unit]}`;
}

export function count(value: number, one: string, many: string): string {
  return `${value.toLocaleString("it-IT", { useGrouping: true })} ${value === 1 ? one : many}`;
}

const RECEIPTS: Record<string, string> = {
  accettazione: "Accettata dal gestore",
  "non-accettazione": "Non accettata",
  "presa-in-carico": "Presa in carico",
  "avvenuta-consegna": "Consegnata",
  "errore-consegna": "Mancata consegna",
  "preavviso-errore-consegna": "Preavviso di mancata consegna",
};

export function receiptLabel(type: string | null): string {
  return RECEIPTS[type ?? ""] ?? "Ricevuta";
}

const OUTCOMES: Record<string, Tone> = { consegnata: "success", accettata: "info", "non consegnata": "danger" };

export function outcomeTone(outcome: string): Tone {
  return OUTCOMES[outcome] ?? "neutral";
}

export function mailboxState(mailbox: AdminMailbox): { label: string; tone: Tone } {
  if (mailbox.state === "attiva") {
    return mailbox.backfill_done
      ? { label: "Aggiornata di continuo", tone: "success" }
      : { label: "Copia dello storico in corso", tone: "info" };
  }
  const states: Record<Exclude<MailboxState, "attiva">, { label: string; tone: Tone }> = {
    misura: { label: "Misurazione in corso", tone: "info" },
    da_confermare: { label: "Pronta: conferma la copia", tone: "warning" },
    pausa: { label: "In pausa", tone: "neutral" },
    bloccata: { label: "Ferma: password da correggere", tone: "danger" },
  };
  return states[mailbox.state];
}

const FRAME_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'";

/**
 * A stranger's HTML, for a frame without scripts: addresses are removed, so nothing opens or loads
 * from outside and a click cannot replace the message with another site. The address stays readable.
 */
export function safeHtml(html: string): string {
  const page = new DOMParser().parseFromString(html, "text/html");
  page.querySelectorAll("script, base, meta, link, iframe, object, embed, form").forEach((node) => {
    if (node.tagName === "FORM") node.replaceWith(...node.childNodes);
    else node.remove();
  });
  page.querySelectorAll("*").forEach((node) => {
    for (const name of ["href", "xlink:href"]) {
      const address = node.getAttribute(name);
      if (address) node.setAttribute("title", address);
      node.removeAttribute(name);
    }
  });
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${FRAME_POLICY}">${page.documentElement.outerHTML}`;
}
