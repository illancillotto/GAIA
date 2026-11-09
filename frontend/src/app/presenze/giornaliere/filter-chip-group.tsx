import type { Dispatch, SetStateAction } from "react";

export function FilterChipGroup<Key extends string>({ title, allLabel, totalCount, options, value, setValue }: {
  title: string;
  allLabel: string;
  totalCount: number;
  options: ReadonlyArray<{ key: Key; label: string; title?: string; count: number }>;
  value: Key | "";
  setValue: Dispatch<SetStateAction<Key | "">>;
}) {
  return (
    <div className="lg:col-span-8">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-400">{title}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setValue("")}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${value === "" ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
        >
          {allLabel} ({totalCount})
        </button>
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            title={option.title}
            onClick={() => setValue((current) => (current === option.key ? "" : option.key))}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${value === option.key ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
          >
            {option.label} ({option.count})
          </button>
        ))}
      </div>
    </div>
  );
}
