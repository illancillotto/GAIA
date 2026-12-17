import type { ReactNode } from "react";

/** Voce richiudibile del pannello. Il contenuto resta montato: filtri e mappe attive non si perdono chiudendola. */
export default function ConsoleSection({ icon, title, hint, open = false, children }: {
  icon: string;
  title: string;
  hint: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/section rounded-2xl border border-slate-200 bg-white">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-emerald-800">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-950">{title}</span>
          <span className="block text-xs leading-5 text-slate-600">{hint}</span>
        </span>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-slate-500 transition group-open/section:rotate-180">expand_more</span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-3">{children}</div>
    </details>
  );
}
