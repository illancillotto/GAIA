"use client";

import Link from "next/link";
import { useState, type ChangeEvent } from "react";

import { AccountSelector } from "@/components/ruolo/poste-dispatch/account-controls";
import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { message, type Command } from "./shared";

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

/** A final notice in force: an original replaced by its recipient copies no longer leaves. */
function inForce(notice: ScarichiNotice): boolean {
  return notice.status === "final" && !notice.replaced_at;
}

/** Only final notices in force with a protocol can be sent. */
export function sendable(notice: ScarichiNotice): boolean {
  return inForce(notice) && Boolean(notice.protocol_reference);
}

type Addresses = "primary" | "second" | "both";
type LotOptions = { includeMaps: boolean; addresses: Addresses; account: number | null };
const ADDRESSES: Record<Addresses, string> = { primary: "indirizzo dell'avviso", second: "secondo indirizzo", both: "entrambi gli indirizzi" };

export const POSTE_PATH = "/ruolo/tributi/solleciti/poste";
export const messagePath = (id: string) => `/ruolo/scarichi/comunicazioni/${id}`;

/** The registered letters being prepared: the operator sends them from Posta Online. */
export function useLot(token: string, command: Command) {
  const [selected, setSelected] = useState<string[]>([]);
  const [options, setOptions] = useState<LotOptions>({ includeMaps: true, addresses: "primary", account: null });
  const [title, setTitle] = useState("");
  const [prepared, setPrepared] = useState<number | null>(null);
  const select = (ids: string[]) => { setPrepared(null); setSelected(ids); };
  const toggle = (id: string) => select(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  const chooseAccount = (account: number | null) => setOptions({ ...options, account });
  const prepare = () => void command.run(async () => {
    const lot = await available(sendScarichi<{ items: unknown[] }>(token, "POST", "/poste/lots", { notice_ids: selected, include_maps: options.includeMaps, addresses: options.addresses, credential_id: options.account, title: title.trim() || null }));
    setPrepared(lot.items.length);
    setSelected([]);
    setTitle("");
  });
  return { selected, select, toggle, options, setOptions, chooseAccount, title, setTitle, prepared, prepare };
}

export type Lot = ReturnType<typeof useLot>;

const addressOption = ([value, label]: [string, string]) => <option key={value} value={value}>{label}</option>;

function LotChoices({ lot }: { lot: Lot }) {
  const { options, setOptions } = lot;
  const chooseAddresses = (event: ChangeEvent<HTMLSelectElement>) => setOptions({ ...options, addresses: event.target.value as Addresses });
  const toggleMaps = () => setOptions({ ...options, includeMaps: !options.includeMaps });
  return <>
    <label>Raccomandate a <select className="form-control w-56" value={options.addresses} onChange={chooseAddresses}>
      {Object.entries(ADDRESSES).map(addressOption)}
    </select></label>
    <label><input type="checkbox" checked={options.includeMaps} onChange={toggleMaps} /> Includi le mappe nelle raccomandate</label>
  </>;
}

/** It appears with the first notice chosen; nothing leaves from here. */
export function LotPanel({ token, lot, notices, busy }: { token: string; lot: Lot; notices: ScarichiNotice[]; busy: boolean }) {
  if (lot.prepared !== null) return <p role="status" className="text-sm text-emerald-800">Lotto di {lot.prepared} raccomandate creato. Le bozze si controllano e si inviano dall&apos;operatore su Posta Online. <Link className="underline" href={POSTE_PATH}>Apri Posta Online</Link></p>;
  if (notices.length === 0) return null;
  return <fieldset className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/40 p-4 text-sm">
    <legend className="px-1 font-medium">Raccomandate da preparare</legend>
    <ul className="flex flex-wrap gap-2">{notices.map((notice) => <li key={notice.id} className="rounded-full border border-slate-300 bg-white px-3 py-1">
      {notice.recipient_name ?? notice.name} <button type="button" aria-label={`Togli ${notice.recipient_name ?? notice.name}`} onClick={() => lot.toggle(notice.id)}>×</button>
    </li>)}</ul>
    <AccountSelector token={token} label="Account Poste" value={lot.options.account} onChange={lot.chooseAccount} />
    <div className="flex flex-wrap items-center gap-3">
      <LotChoices lot={lot} />
      <input aria-label="Titolo del lotto (facoltativo)" placeholder="Titolo del lotto (facoltativo)" className="form-control w-56" value={lot.title} onChange={(event) => lot.setTitle(event.target.value)} />
      <button type="button" className="btn-primary" disabled={busy || lot.options.account === null} onClick={lot.prepare}>Prepara raccomandate ({notices.length})</button>
      <button type="button" className="btn-secondary" onClick={() => lot.select([])}>Annulla</button>
    </div>
    <p className="text-slate-600">GAIA prepara soltanto: le raccomandate le invia l&apos;operatore su Posta Online.</p>
  </fieldset>;
}
