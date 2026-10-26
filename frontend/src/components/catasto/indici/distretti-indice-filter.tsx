"use client";

export const DISTRETTI_INDICE_FILTER_ALL = "__all__";

export type DistrettiIndiceOption = {
  key: string;
  label: string;
};

export function DistrettiIndiceFilter({
  options,
  value,
  onChange,
}: {
  options: DistrettiIndiceOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5f7d68]">Filtra per indice</p>
      <div
        className="rounded-[1.75rem] border border-[#d7e4da] bg-[#f7fbf8] p-1.5 shadow-sm"
        role="radiogroup"
        aria-label="Filtra per indice"
      >
        <div className="flex max-w-full flex-wrap gap-1">
          <button
            type="button"
            role="radio"
            aria-checked={value === DISTRETTI_INDICE_FILTER_ALL}
            className={
              value === DISTRETTI_INDICE_FILTER_ALL
                ? "rounded-full bg-[#1d4e35] px-3.5 py-2 text-xs font-semibold text-white shadow-sm"
                : "rounded-full px-3.5 py-2 text-xs font-semibold text-[#5f7d68] transition hover:bg-white hover:text-[#1d4e35]"
            }
            onClick={() => onChange(DISTRETTI_INDICE_FILTER_ALL)}
          >
            Tutti
          </button>
          {options.map((item) => {
            const isSelected = value === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={
                  isSelected
                    ? "rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-[#1d4e35] shadow-sm ring-1 ring-[#1d4e35]/15"
                    : "rounded-full px-3.5 py-2 text-xs font-semibold text-[#5f7d68] transition hover:bg-white hover:text-[#1d4e35]"
                }
                onClick={() => onChange(item.key)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
