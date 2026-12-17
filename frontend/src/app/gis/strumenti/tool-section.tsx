import type { ReactNode } from "react";

export function ToolSection({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-gray-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-lg font-semibold text-gray-950">{title}</span>
          <span className="mt-1 block text-sm text-gray-600">{hint}</span>
        </span>
        <span className="shrink-0 rounded-full bg-[#EAF3E8] px-4 py-2 text-sm font-semibold text-[#1D4E35] group-open:hidden">Apri</span>
        <span className="hidden shrink-0 rounded-full bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-600 group-open:inline">Chiudi</span>
      </summary>
      <div className="border-t border-gray-100 p-5">{children}</div>
    </details>
  );
}
