import type { Dispatch, SetStateAction } from "react";

import type { DayFocusFilter } from "./collaborator-rows";
import type { DayOperationalSummary } from "./monthly-record-insights";

const filters = [
  {
    kind: "anomalies", label: "anomalie", shortLabel: "anom.",
    active: "bg-red-700 text-white ring-red-700",
    idle: "bg-red-50 text-red-700 ring-red-200 hover:bg-red-100",
  },
  {
    kind: "requests", label: "richieste", shortLabel: "ric.",
    active: "bg-sky-700 text-white ring-sky-700",
    idle: "bg-sky-50 text-sky-700 ring-sky-200 hover:bg-sky-100",
  },
] as const;

type Props = {
  iso: string;
  summary?: Pick<DayOperationalSummary, "anomalies" | "requests">;
  focus: DayFocusFilter;
  setFocus: Dispatch<SetStateAction<DayFocusFilter>>;
};

export function DayFocusButtons({ iso, summary, focus, setFocus }: Props) {
  const buttons = filters
    .map((filter) => ({ ...filter, count: summary?.[filter.kind] ?? 0 }))
    .filter(({ count }) => count > 0);

  if (!buttons.length) return <span className="text-[10px] leading-none text-slate-300">-</span>;

  return buttons.map(({ kind, label, shortLabel, active, idle, count }) => {
    const isSelected = (value: DayFocusFilter) => value?.iso === iso && value.kind === kind;
    return (
      <button
        key={kind}
        type="button"
        onClick={() => setFocus((current) => isSelected(current) ? null : { iso, kind })}
        className={`w-[68px] rounded-lg px-2 py-1 text-[10px] font-bold leading-none ring-1 ring-inset transition ${isSelected(focus) ? active : idle}`}
        title={`${iso} · ${count} ${label}`}
      >
        {count} {shortLabel}
      </button>
    );
  });
}
