"use client";

import type { Communication } from "@/types/communications";
import type { DispatchRow, ExtraDispatch } from "@/types/ruolo-scarichi";
import { messageLabel } from "./pec-status";
import { ADDITIONAL } from "./use-pec-draft";

type Props = { row: DispatchRow | undefined; current: Communication | null; busy: boolean; onMain: () => void; onExtra: (extra: ExtraDispatch) => void };

const toWrite = (extra: ExtraDispatch) => !extra.message || extra.message.state === "failed";

function extraState(extra: ExtraDispatch): string {
  if (!extra.message) return "da scrivere";
  return extra.message.state === "failed" ? "non riuscita, da riscrivere" : messageLabel(extra.message.state);
}

/** The additional PEC being written, if any: the one whose address is the recipient. */
export function currentExtra(row: DispatchRow | undefined, message: Communication | null): ExtraDispatch | undefined {
  if (message?.purpose !== ADDITIONAL) return undefined;
  return row?.extras?.find((extra) => extra.address === message.recipient.toLowerCase());
}

/** «Altre PEC»: the same message to the taxpayer's additional addresses, one at a time. */
export function PecExtras({ row, current, busy, onMain, onExtra }: Props) {
  const extras = row?.extras ?? [];
  if (extras.length === 0) return null;
  const shown = currentExtra(row, current);
  return <section aria-label="Altre PEC" className="space-y-2 border-b border-gray-100 px-5 py-2 text-sm">
    {row?.blocker && <p role="alert" className="text-amber-800">La PEC principale non può partire: {row.blocker}. Le altre PEC partono lo stesso, ma la notifica si perfeziona solo con la consegna alla PEC principale.</p>}
    <ul className="flex flex-wrap items-center gap-3">
      {current?.purpose === ADDITIONAL && <li><button type="button" className="btn-secondary" disabled={busy} onClick={onMain}>Torna alla PEC principale</button></li>}
      {extras.map((extra) => <li key={extra.id} className="flex flex-wrap items-center gap-2">
        <span><strong>{extra.label}</strong>: {extra.address} · {extraState(extra)}</span>
        {extra.id !== shown?.id && <button type="button" className="btn-secondary" disabled={busy} onClick={() => onExtra(extra)}>{toWrite(extra) ? `Scrivi PEC a ${extra.address}` : `Apri PEC a ${extra.address}`}</button>}
      </li>)}
    </ul>
  </section>;
}

/** Who the confirmation names: the address and, for an additional PEC, its role. */
export function whom(message: Communication, extra: ExtraDispatch | undefined): string {
  if (message.purpose !== ADDITIONAL) return "";
  return extra ? ` (PEC aggiuntiva: ${extra.label})` : " (PEC aggiuntiva)";
}
