"use client";

import { useState, type ComponentProps } from "react";

import { SearchIcon } from "@/components/ui/icons";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { NoticeList } from "./notice-list";

/** Lower case without accents, so «Società» matches «societa». */
function fold(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** The notices whose taxpayer, holder, number or protocol contain every word of the query. */
export function filterNotices(items: ScarichiNotice[], query: string): ScarichiNotice[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return items;
  return items.filter((notice) => {
    const text = fold([notice.name, notice.tax_code, notice.notice_number, notice.recipient_name, notice.recipient_tax_code, notice.protocol_reference].filter(Boolean).join(" "));
    return words.every((word) => text.includes(word));
  });
}

export function NoticeSearch({ value, onChange, shown, total }: { value: string; onChange: (value: string) => void; shown: number; total: number }) {
  return <div className="space-y-1">
    <label className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
      <span className="sr-only">Cerca avviso</span>
      <SearchIcon className="h-5 w-5 shrink-0 text-gray-400" />
      <input className="w-full border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400" type="search" maxLength={100}
        placeholder="Cerca per nome, codice fiscale, partita IVA, numero avviso o protocollo" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
    {value.trim() && <p className="text-xs text-gray-500" aria-live="polite">{shown} di {total} avvisi</p>}
  </div>;
}

/** The list of the notices under its search bar; the filter stays while the list reloads.
 * Cancelled notices stay out of the list, and of the preview's «1 di N», until asked for. */
export function SearchableNoticeList({ items, ...list }: ComponentProps<typeof NoticeList>) {
  const [query, setQuery] = useState("");
  const [withCancelled, setWithCancelled] = useState(false);
  const cancelled = items.filter((notice) => notice.status === "cancelled").length;
  const listed = withCancelled ? items : items.filter((notice) => notice.status !== "cancelled");
  const shown = filterNotices(listed, query);
  return <>
    <NoticeSearch value={query} onChange={setQuery} shown={shown.length} total={listed.length} />
    {cancelled > 0 && <button type="button" className="btn-secondary" aria-pressed={withCancelled} onClick={() => setWithCancelled(!withCancelled)}>
      {withCancelled ? `Nascondi annullati (${cancelled})` : `Mostra annullati (${cancelled})`}</button>}
    <NoticeList items={shown} {...list} />
  </>;
}
