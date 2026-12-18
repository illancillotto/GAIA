"use client";

import { useState } from "react";

import { SearchIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { activeFilters, daysAgo, EMPTY_FILTERS } from "./presentation";
import type { Filters, Mailbox } from "./types";

type Props = { filters: Filters; mailboxes: Mailbox[]; onChange: (change: Partial<Filters>) => void };

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return <button type="button" aria-pressed={active} onClick={onClick}
    className={cn("rounded-full border px-3 py-1.5 text-sm transition", active ? "border-[#1D4E35] bg-[#EAF3E8] font-medium text-[#1D4E35]" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50")}>
    {children}
  </button>;
}

const PERIODS: [string, number][] = [["Ultimi 7 giorni", 7], ["Ultimi 30 giorni", 30], ["Ultimo anno", 365]];
const DETAILS: [keyof Filters & ("sender" | "recipient" | "subject" | "filename"), string][] = [
  ["sender", "Mittente"], ["recipient", "Destinatario"], ["subject", "Oggetto"], ["filename", "Nome dell'allegato"],
];

/** One box for everything; the rest narrows the same results and is never required. */
export function SearchBar({ filters, mailboxes, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const toggle = (direction: "in" | "out") => onChange({ direction: filters.direction === direction ? "" : direction });
  return <section aria-label="Ricerca" className="panel-card space-y-3">
    <label className="relative block">
      <span className="sr-only">Cerca nella posta</span>
      <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
      <input type="search" autoFocus maxLength={300} value={filters.q} onChange={(event) => onChange({ q: event.target.value })}
        placeholder="Cerca un nome, una parola, un numero, un indirizzo, un allegato…"
        className="h-12 w-full rounded-xl border border-gray-200 bg-white pl-12 pr-4 text-base outline-none focus:border-[#1D4E35] focus:ring-2 focus:ring-[#EAF3E8]" />
    </label>
    <div className="flex flex-wrap items-center gap-2">
      {mailboxes.length > 1 && <select aria-label="Casella" className="form-control !w-auto max-w-full" value={filters.mailbox_id} onChange={(event) => onChange({ mailbox_id: event.target.value })}>
        <option value="">Tutte le caselle</option>
        {mailboxes.map((box) => <option key={box.id} value={box.id}>{box.name}</option>)}
      </select>}
      <Chip active={filters.direction === "in"} onClick={() => toggle("in")}>Arrivati</Chip>
      <Chip active={filters.direction === "out"} onClick={() => toggle("out")}>Inviati</Chip>
      <Chip active={filters.with_attachments} onClick={() => onChange({ with_attachments: !filters.with_attachments })}>Con allegati</Chip>
      {PERIODS.map(([label, days]) => {
        const active = !filters.to_date && filters.from_date === daysAgo(days);
        return <Chip key={label} active={active} onClick={() => onChange({ from_date: active ? "" : daysAgo(days), to_date: "" })}>{label}</Chip>;
      })}
      <button type="button" aria-expanded={open} className="px-2 py-1.5 text-sm font-medium text-[#1D4E35] underline" onClick={() => setOpen(!open)}>Altri filtri</button>
      {Object.keys(activeFilters(filters)).length > 0 && <button type="button" className="px-2 py-1.5 text-sm text-gray-600 underline" onClick={() => onChange(EMPTY_FILTERS)}>Azzera</button>}
    </div>
    {open && <div className="grid gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2 lg:grid-cols-3">
      {DETAILS.map(([key, label]) => <label key={key} className="text-sm text-gray-700">{label}
        <input className="form-control mt-1" maxLength={200} value={filters[key]} onChange={(event) => onChange({ [key]: event.target.value })} />
      </label>)}
      <label className="text-sm text-gray-700">Dal giorno
        <input type="date" className="form-control mt-1" value={filters.from_date} max={filters.to_date || undefined} onChange={(event) => onChange({ from_date: event.target.value })} />
      </label>
      <label className="text-sm text-gray-700">Al giorno
        <input type="date" className="form-control mt-1" value={filters.to_date} min={filters.from_date || undefined} onChange={(event) => onChange({ to_date: event.target.value })} />
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={filters.receipts} onChange={(event) => onChange({ receipts: event.target.checked })} /> Mostra anche le ricevute PEC</label>
      <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={filters.trash} onChange={(event) => onChange({ trash: event.target.checked })} /> Guarda nel cestino</label>
    </div>}
  </section>;
}
