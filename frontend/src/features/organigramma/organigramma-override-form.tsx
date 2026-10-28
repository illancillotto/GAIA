import type { ReactNode } from "react";

export function dateInputToIso(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function OverrideField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5f6d61]">{label}</span>
      {children}
    </label>
  );
}
