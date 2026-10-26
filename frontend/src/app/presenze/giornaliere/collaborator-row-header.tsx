import { Fragment } from "react";

import { Badge } from "@/components/ui/badge";
import type { PresenzeCollaborator } from "@/types/api";
import { buildMonthlyOperationalSummary, collaboratorProfileBadgeLabel, collaboratorSaturdayPolicyLabel, formatHoursCompact, operaiGroupBadgeVariant } from "./collaborator-summary-model";
import type { CollaboratorMonthTotals } from "./monthly-record-insights";

export function CollaboratorRowHeader({ collaborator, totals, rowTone, onOpen }: {
  collaborator: PresenzeCollaborator;
  totals: CollaboratorMonthTotals;
  rowTone: string;
  onOpen: (collaboratorId: string) => void;
}) {
  const { supplements, absences } = buildMonthlyOperationalSummary(totals);
  const saturdayPolicyLabel = collaboratorSaturdayPolicyLabel(collaborator);
  return (
    <th className={`sticky left-0 z-10 w-[16rem] min-w-[16rem] border-b border-r border-slate-200 px-4 py-3 text-left align-top shadow-[8px_0_16px_-18px_rgba(15,23,42,0.9)] transition group-hover:bg-emerald-50/40 ${rowTone}`}>
      <button
        type="button"
        onClick={() => onOpen(collaborator.id)}
        className="block text-left text-[15px] font-semibold leading-tight text-slate-950 hover:underline"
      >
        {collaborator.name}
      </button>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
        <span className="font-semibold text-slate-500">{collaborator.employee_code}</span>
        <span className="text-slate-500">{collaboratorProfileBadgeLabel(collaborator)}</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
        <Badge variant={operaiGroupBadgeVariant(collaborator.operai_group)}>
          {collaboratorProfileBadgeLabel(collaborator)}
        </Badge>
        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600">Lavorate ord. {formatHoursCompact(totals.ordinary)}h</span>
        {saturdayPolicyLabel ? (
          <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-700">
            {saturdayPolicyLabel}
          </span>
        ) : null}
        {totals.km > 0 ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-700">{totals.km} km</span> : null}
        {totals.trasferta > 0 ? <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-700">Trasf {formatHoursCompact(totals.trasferta)}h</span> : null}
        {totals.anomalies > 0 ? <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-700">{totals.anomalies} ⚠</span> : null}
      </div>
      {supplements.length + absences.length > 0 ? (
        <div className="mt-2 overflow-hidden rounded-lg border border-slate-200 bg-white/80 text-[10px]">
          <div className="grid grid-cols-[minmax(0,1fr)_5.75rem]">
            {supplements.map((entry) => (
              <Fragment key={entry.key}>
                <div className={entry.gridLabelClass}>{entry.label}</div>
                <div className={entry.gridValueClass}>{entry.value}</div>
              </Fragment>
            ))}
            {absences.map((entry) => (
              <div key={entry.cause} className="contents">
                <div className={`${entry.border} px-2 py-1.5 font-medium ${entry.tone.label}`}>
                  {entry.label}
                </div>
                <div className={`${entry.border} border-l border-slate-100 px-2 py-1.5 text-right font-semibold ${entry.tone.value}`}>
                  {entry.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </th>
  );
}
