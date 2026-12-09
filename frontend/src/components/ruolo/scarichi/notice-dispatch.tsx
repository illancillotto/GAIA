"use client";

import Link from "next/link";
import { useState } from "react";

import { previewScarichi, sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { NoticeDelivery, ScarichiAttachment, ScarichiNotice } from "@/types/ruolo-scarichi";
import { KINDS } from "./attachments-panel";
import { message, useResource, type Command } from "./shared";

export const UNAVAILABLE = "Funzione non ancora disponibile";
const MISSING_ROUTE = new Set(["Not Found", "Method Not Allowed"]);

/** A route that the backend does not expose yet reads as "not available", not as a failure. */
export function availability(text: string): string {
  return MISSING_ROUTE.has(text) ? UNAVAILABLE : text;
}

async function available<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    throw new Error(availability(message(error)));
  }
}

/** Only final notices with a protocol can be sent. */
export function sendable(notice: ScarichiNotice): boolean {
  return notice.status === "final" && Boolean(notice.protocol_reference);
}

type Channel = "pec" | "email";

export const messagePath = (id: string) => `/ruolo/scarichi/comunicazioni/${id}`;
type Outcome = { text: string; href: string; link: string };

export function useDispatch(token: string, command: Command) {
  const [selected, setSelected] = useState<string[]>([]);
  const [channel, setChannel] = useState<Channel>("pec");
  const [includeMaps, setIncludeMaps] = useState(true);
  const [title, setTitle] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  const preparePec = (notice: ScarichiNotice) => void command.run(async () => {
    const draft = await available(sendScarichi<{ id: string }>(token, "POST", `/notices/${notice.id}/pec`, { channel }));
    setOutcome({
      text: `Bozza ${channel === "pec" ? "PEC" : "email"} creata per ${notice.notice_number ?? notice.tax_code}. Va verificata e approvata prima dell'invio.`,
      href: messagePath(draft.id), link: "Apri la bozza",
    });
  });
  const prepareLot = () => void command.run(async () => {
    await available(sendScarichi(token, "POST", "/poste/lots", { notice_ids: selected, include_maps: includeMaps, title: title.trim() || null }));
    setOutcome({
      text: `Lotto di ${selected.length} raccomandate creato. Le bozze si controllano e si inviano dall'operatore su Posta Online.`,
      href: "/ruolo/tributi/solleciti/poste", link: "Apri Posta Online",
    });
    setSelected([]);
    setTitle("");
  });
  return { selected, toggle, channel, setChannel, includeMaps, setIncludeMaps, title, setTitle, outcome, preparePec, prepareLot };
}

export type Dispatch = ReturnType<typeof useDispatch>;

export function DispatchBar({ dispatch, busy }: { dispatch: Dispatch; busy: boolean }) {
  return <fieldset className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
    <legend className="px-1 font-medium">Preparazione invii</legend>
    <p className="text-slate-600">GAIA prepara soltanto: la PEC parte dopo l&apos;approvazione nel modulo Comunicazioni, la raccomandata la invia l&apos;operatore su Posta Online.</p>
    <div className="flex flex-wrap items-center gap-3">
      <label>Canale per «Prepara PEC» <select className="form-control w-48" value={dispatch.channel} onChange={(event) => dispatch.setChannel(event.target.value as Channel)}>
        <option value="pec">PEC</option><option value="email">Email di cortesia</option>
      </select></label>
      <label><input type="checkbox" checked={dispatch.includeMaps} onChange={() => dispatch.setIncludeMaps(!dispatch.includeMaps)} /> Includi le mappe nelle raccomandate</label>
      <input aria-label="Titolo del lotto (facoltativo)" placeholder="Titolo del lotto (facoltativo)" className="form-control w-56" value={dispatch.title} onChange={(event) => dispatch.setTitle(event.target.value)} />
      <button type="button" className="btn-primary" disabled={busy || dispatch.selected.length === 0} onClick={dispatch.prepareLot}>Prepara raccomandate ({dispatch.selected.length})</button>
    </div>
    {dispatch.outcome && <p role="status" className="text-emerald-800">{dispatch.outcome.text} <Link className="underline" href={dispatch.outcome.href}>{dispatch.outcome.link}</Link></p>}
  </fieldset>;
}

export function FrozenAttachments({ token, items, command }: { token: string; items: ScarichiAttachment[] | undefined; command: Command }) {
  if (!items?.length) return <span className="text-slate-500">—</span>;
  return <ul className="space-y-1">{items.map((item) => <li key={item.id}>
    <button type="button" className="underline" disabled={command.busy} onClick={() => void command.run(() => previewScarichi(token, `/attachments/${item.id}/pdf`))}>{KINDS[item.kind]}</button>
    <small> {item.pages} pag.</small>
  </li>)}</ul>;
}

export function DeliveryDetails({ token, id, revision }: { token: string; id: string; revision: number }) {
  const { data, error } = useResource<NoticeDelivery>(token, `/notices/${id}/delivery`, revision);
  if (error) return <p role="alert" className="text-xs text-rose-800">{availability(error)}</p>;
  if (!data) return <p role="status" className="text-xs">Caricamento consegna...</p>;
  const { pec, email, poste } = data.channels;
  const messages = [...pec, ...email];
  return <div aria-label="Stato consegna" className="text-xs">
    <p>Notifica: {data.notification_state ?? "nessuna evidenza"}</p>
    {data.pec.blocker && <p className="text-amber-800">PEC: {data.pec.blocker}</p>}
    {messages.length + poste.length === 0 && <p>Nessun invio preparato.</p>}
    <ul>
      {messages.map((item) => <li key={item.id}>
        <Link className="underline" href={messagePath(item.id)}>{item.channel.toUpperCase()}</Link>: {item.state}{item.recipient && ` a ${item.recipient}`}
        {item.last_receipt && ` · ricevuta ${item.last_receipt.kind}`}
      </li>)}
      {poste.map((item) => <li key={item.id}>Raccomandata: {item.status}{item.tracking_number && `, ${item.tracking_number}`}</li>)}
    </ul>
  </div>;
}
