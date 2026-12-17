import type { DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";
import { addresseePec, extrasToWrite, pecStatus, type PecStatus } from "./pec-status";

/** Where a practice is shown: still to send, sent, or out of the way (cancelled, replaced by its copies). */
export type Place = "todo" | "sent" | "archive";
/** The only thing to do next on a practice still to send. */
export type Step = "confirm" | "protocol" | "write" | "extra" | "post" | "lot" | "fix" | "check";
/** How a practice already sent ended. */
export type Ending = "delivered" | "waiting" | "mailed";
export type Group = Step | Ending | "out";

export type Practice = { notice: ScarichiNotice; row?: DispatchRow; place: Place; group: Group; status: PecStatus };

const GREY = "bg-slate-100 text-slate-700";
const AMBER = "bg-amber-100 text-amber-900";
const still = (label: string, tone: string, detail?: string): PecStatus => ({ label, tone, detail, writable: false, sent: false });

/** The notice left, but one of its additional PECs needs attention: its receipts stay at hand. */
const partly = (label: string, detail: string): PecStatus => ({ ...still(label, AMBER, detail), sent: true });

const LOST = new Set(["not_delivered", "uncertain"]);

/** A PEC that left: something may still be due, otherwise the practice is sent. */
function afterSending(row: DispatchRow, status: PecStatus): Pick<Practice, "place" | "group" | "status"> {
  const state = row.message?.state ?? "";
  if (row.poste !== "sent" && state === "not_delivered") return { place: "todo", group: "fix", status };
  if (row.poste !== "sent" && state === "uncertain") return { place: "todo", group: "check", status };
  if (extrasToWrite(row) > 0) return { place: "todo", group: "extra", status: partly("Manca un'altra PEC", "L'avviso è partito: resta da scrivere la PEC aggiuntiva.") };
  if (row.extras?.some((extra) => extra.message && LOST.has(extra.message.state))) return { place: "todo", group: "check", status: partly("Altra PEC da verificare", "L'avviso è partito, ma una PEC aggiuntiva non risulta consegnata.") };
  if (row.poste === "sent") return { place: "sent", group: "mailed", status };
  return { place: "sent", group: state === "delivered" ? "delivered" : "waiting", status };
}

function beforeSending(notice: ScarichiNotice, row: DispatchRow | undefined, status: PecStatus): Step {
  if (!row) return "check";
  if (row.poste) return "lot";
  if (!notice.protocol_reference) return "protocol";
  if (status.writable) return "write";
  return addresseePec(notice) ? "fix" : "post";
}

/** Every notice is in one place only, with one next step. */
export function practiceOf(notice: ScarichiNotice, row: DispatchRow | undefined): Practice {
  if (notice.status === "cancelled") return { notice, row, place: "archive", group: "out", status: still("Annullato", GREY, notice.cancel_reason ?? undefined) };
  if (notice.replaced_at) return { notice, row, place: "archive", group: "out", status: still("Sostituito dalle copie", GREY, "Partono le copie intestate ai destinatari.") };
  if (notice.status === "draft") return { notice, row, place: "todo", group: "confirm", status: still("Bozza da confermare", AMBER) };
  const status = pecStatus(notice, row);
  if (row && status.sent) return { notice, row, ...afterSending(row, status) };
  return { notice, row, place: "todo", group: beforeSending(notice, row, status), status };
}

const URGENT = new Set<Group>(["fix", "check"]);

/** What went wrong comes first, then the alphabet. */
export function byUrgency(a: Practice, b: Practice): number {
  return Number(URGENT.has(b.group)) - Number(URGENT.has(a.group)) || a.notice.name.localeCompare(b.notice.name, "it");
}

/** The practices of each year, to tell beside the riparto whether its notices have left. */
export function countByYear(practices: Practice[]): Map<number, { todo: number; sent: number }> {
  const years = new Map<number, { todo: number; sent: number }>();
  for (const { notice, place } of practices) {
    if (place === "archive") continue;
    for (const { year } of notice.positions) {
      const count = years.get(year) ?? { todo: 0, sent: 0 };
      years.set(year, { ...count, [place]: count[place] + 1 });
    }
  }
  return years;
}
