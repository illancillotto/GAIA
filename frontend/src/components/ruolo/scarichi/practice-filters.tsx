"use client";

import { filterNotices, NoticeSearch } from "./notice-search";
import type { Group, Place, Practice } from "./practice";

const GROUPS: [Group, string, string][] = [
  ["fix", "Indirizzi da correggere", "bg-rose-100 text-rose-800"],
  ["check", "Da verificare", "bg-rose-100 text-rose-800"],
  ["confirm", "Bozze da confermare", "bg-amber-100 text-amber-900"],
  ["protocol", "Da protocollare", "bg-amber-100 text-amber-900"],
  ["write", "PEC da scrivere", "bg-sky-100 text-sky-900"],
  ["extra", "Altre PEC da scrivere", "bg-sky-100 text-sky-900"],
  ["post", "Da raccomandata", "bg-sky-100 text-sky-900"],
  ["lot", "Raccomandate in preparazione", "bg-slate-100 text-slate-700"],
  ["delivered", "Consegnate", "bg-emerald-100 text-emerald-900"],
  ["waiting", "In attesa di ricevuta", "bg-sky-100 text-sky-900"],
  ["mailed", "Raccomandate", "bg-emerald-100 text-emerald-900"],
];

export type Search = { query: string; year: number | null };

/** The practices that match the words and the year; the two counters follow them. */
export function searchPractices(practices: Practice[], { query, year }: Search): Practice[] {
  const found = new Set(filterNotices(practices.map((item) => item.notice), query));
  return practices.filter(({ notice }) => found.has(notice) && (year === null || notice.positions.some((row) => row.year === year)));
}

type SearchProps = { practices: Practice[]; value: Search; onChange: (value: Search) => void; shown: number };

export function PracticeSearch({ practices, value, onChange, shown }: SearchProps) {
  const years = [...new Set(practices.flatMap(({ notice }) => notice.positions.map((row) => row.year)))].sort();
  return <div className="flex flex-wrap items-start gap-3">
    <div className="min-w-64 flex-1"><NoticeSearch value={value.query} onChange={(query) => onChange({ ...value, query })} shown={shown} total={practices.length} /></div>
    <label className="text-sm">Anno <select className="form-control w-32" value={value.year ?? ""} onChange={(event) => onChange({ ...value, year: Number(event.target.value) || null })}>
      <option value="">Tutti</option>
      {years.map((year) => <option key={year} value={year}>{year}</option>)}
    </select></label>
  </div>;
}

const PLACES: Record<Place, string> = { todo: "Da inviare", sent: "Inviate", archive: "Annullate e sostituite" };

/** The two lists that matter; the practices out of the way stay apart, and only when there are any. */
export function PlaceTabs({ practices, value, onChange }: { practices: Practice[]; value: Place; onChange: (place: Place) => void }) {
  const count = (place: Place) => practices.filter((item) => item.place === place).length;
  const shown = (Object.keys(PLACES) as Place[]).filter((place) => place !== "archive" || value === place || count(place) > 0);
  return <div role="tablist" aria-label="Pratiche" className="flex flex-wrap items-center gap-2">
    {shown.map((place) => <button key={place} type="button" role="tab" aria-selected={value === place} onClick={() => onChange(place)}
      className={`${value === place ? "btn-primary" : "btn-secondary"} ${place === "archive" ? "" : "!px-5 !py-3 !text-base"}`}>{PLACES[place]} <strong className="ml-1">{count(place)}</strong></button>)}
  </div>;
}

/** One button per kind of practice in the list, when there is more than one; a click keeps only those. */
export function GroupFilter({ practices, value, onChange }: { practices: Practice[]; value: Group | null; onChange: (group: Group | null) => void }) {
  const count = (group: Group) => practices.filter((item) => item.group === group).length;
  const present = GROUPS.filter(([group]) => count(group) > 0);
  if (present.length < 2) return null;
  return <div role="group" aria-label="Che cosa manca" className="flex flex-wrap items-center gap-2 text-sm">
    {present.map(([group, label, tone]) => <button key={group} type="button" aria-pressed={value === group} onClick={() => onChange(value === group ? null : group)}
      className={`rounded-full px-3 py-1 font-medium ${tone} ${value === group ? "ring-2 ring-slate-600" : ""}`}>{label}: {count(group)}</button>)}
    {value && <button type="button" className="underline" onClick={() => onChange(null)}>Vedi tutte</button>}
  </div>;
}
