import { useEffect, useRef, type ReactNode } from "react";

import { SearchIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

type Option<T extends string> = { value: T; label: string };

/** Apre una sola volta l'elemento indicato da `?<param>=`, se presente fra quelli caricati. */
export function useRequestedItem<T extends { id: string | number }>(param: string, items: T[], select: (id: T["id"]) => void): void {
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current || items.length === 0) return;
    handled.current = true;
    const requested = new URLSearchParams(window.location.search).get(param);
    const match = items.find((item) => String(item.id) === requested);
    if (match) select(match.id);
  }, [param, items, select]);
}

export function SearchField({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="relative min-w-60 flex-1">
      <span className="sr-only">{label}</span>
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input className="form-control pl-9" type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

export function ResetFiltersButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="text-sm font-medium text-[#1D4E35] hover:underline" onClick={onClick}>Azzera filtri</button>;
}

type ViewFiltersProps<T extends string> = { views: Option<T>[]; active: T; count: (view: T) => number; onSelect: (view: T) => void };

export function ViewFilters<T extends string>({ views, active, count, onSelect }: ViewFiltersProps<T>) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtri rapidi">
      {views.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={active === value}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm transition",
            active === value
              ? "border-[#1D4E35] bg-[#1D4E35] font-medium text-white"
              : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50",
          )}
          onClick={() => onSelect(value)}
        >
          {label} <span className={active === value ? "text-white/75" : "text-gray-400"}>{count(value)}</span>
        </button>
      ))}
    </div>
  );
}

export function StatusDot({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", className)} />;
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-gray-900">{children}</dd>
    </div>
  );
}

type DrawerTabsProps<T extends string> = { tabs: Option<T>[]; active: T; panels: Record<T, ReactNode>; onSelect: (tab: T) => void };

/** Le schede restano montate: cambiando scheda non si perdono dati mostrati una sola volta e non si ripetono richieste. */
export function DrawerTabs<T extends string>({ tabs, active, panels, onSelect }: DrawerTabsProps<T>) {
  return (
    <>
      <div className="-mx-5 -mt-5 mb-5 flex gap-1 overflow-x-auto border-b border-gray-100 px-5" role="tablist" aria-label="Sezioni della scheda">
        {tabs.map(({ value, label }) => (
          <button
            key={value}
            id={`drawer-tab-${value}`}
            type="button"
            role="tab"
            aria-selected={active === value}
            aria-controls={`drawer-panel-${value}`}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-3 text-sm transition",
              active === value ? "border-[#1D4E35] font-medium text-[#1D4E35]" : "border-transparent text-gray-500 hover:text-gray-800",
            )}
            onClick={() => onSelect(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {tabs.map(({ value }) => (
        <div key={value} id={`drawer-panel-${value}`} role="tabpanel" aria-labelledby={`drawer-tab-${value}`} hidden={active !== value}>{panels[value]}</div>
      ))}
    </>
  );
}
