"use client";

import type { NoticeCheck, ScarichiNotice } from "@/types/ruolo-scarichi";

const TONES: Record<NoticeCheck["level"], string> = { high: "bg-rose-100 text-rose-800", medium: "bg-amber-100 text-amber-900", info: "bg-sky-100 text-sky-800" };
const LEVELS: Record<NoticeCheck["level"], string> = { high: "Da risolvere", medium: "Da verificare", info: "Nota" };

export const checksOf = (notice: ScarichiNotice): NoticeCheck[] => notice.review?.checks ?? [];

/** Points shared by every notice, and the text: counted above the list, not repeated on each row. */
export function sharedCodes(notices: ScarichiNotice[]): Set<string> {
  const codes = notices.length > 1 ? checksOf(notices[0]).map((check) => check.code) : [];
  return new Set(["text", ...codes.filter((code) => notices.every((notice) => checksOf(notice).some((check) => check.code === code)))]);
}

export function CheckBadges({ notice, shared }: { notice: ScarichiNotice; shared: Set<string> }) {
  const own = checksOf(notice).filter((check) => !shared.has(check.code));
  if (own.length === 0) return <span className="text-slate-500">—</span>;
  return <ul className="flex max-w-xs flex-wrap gap-1">
    {own.map((check, index) => <li key={`${check.code}-${index}`} title={check.message} className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES[check.level]}`}>{check.label}</li>)}
  </ul>;
}

export function CheckList({ notice }: { notice: ScarichiNotice }) {
  const checks = checksOf(notice);
  if (checks.length === 0) return <p className="text-sm text-emerald-800">Nessun punto da controllare.</p>;
  return <ul aria-label="Punti da controllare" className="space-y-2 text-sm">
    {checks.map((check, index) => <li key={`${check.code}-${index}`} className={`rounded-xl px-3 py-2 ${TONES[check.level]}`}>
      <strong className="block">{check.label}<span className="float-right text-xs font-normal">{LEVELS[check.level]}</span></strong>
      <span className="break-words">{check.message}</span>
    </li>)}
  </ul>;
}

/** How many notices need each kind of attention; a click keeps only those. */
export function CheckFilter({ notices, value, onChange }: { notices: ScarichiNotice[]; value: string | null; onChange: (code: string | null) => void }) {
  const counts = new Map<string, { check: NoticeCheck; total: number }>();
  for (const notice of notices) {
    for (const check of new Map(checksOf(notice).map((item) => [item.code, item])).values()) {
      counts.set(check.code, { check, total: (counts.get(check.code)?.total ?? 0) + 1 });
    }
  }
  if (counts.size === 0) return null;
  return <div role="group" aria-label="Da controllare" className="flex flex-wrap items-center gap-2 text-sm">
    <span className="font-medium">Da controllare:</span>
    {[...counts.values()].map(({ check, total }) => <button key={check.code} type="button" aria-pressed={value === check.code} onClick={() => onChange(value === check.code ? null : check.code)}
      className={`rounded-full px-3 py-1 text-xs font-medium ${TONES[check.level]} ${value === check.code ? "ring-2 ring-slate-600" : ""}`}>{check.label} ({total})</button>)}
    {value && <button type="button" className="underline" onClick={() => onChange(null)}>Mostra tutti</button>}
  </div>;
}
