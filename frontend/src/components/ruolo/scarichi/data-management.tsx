"use client";

import { useState } from "react";

import type { ScarichiYear } from "@/types/ruolo-scarichi";
import { RipartoDashboard } from "./dashboard";
import { PositionsPanel } from "./positions-panel";
import { countByYear } from "./practice";
import type { Access } from "./shared";
import { usePractices } from "./use-practices";
import { YearDetail } from "./year-detail";
import { YearsPanel } from "./years-panel";

const VIEWS = { riparto: "Riparto", annualita: "Annualità", posizioni: "Posizioni pluriennali" };
type View = keyof typeof VIEWS;
type Props = { access: Access; years: ScarichiYear[]; revision: number; onChange: () => void; focus?: number };

/** «Riparto e dati»: what comes before the notices, apart from the everyday path. With «focus» it opens
 * on the recipients of that year, where an address is corrected. Source data are for approvers only. */
export function DataManagement({ focus, ...props }: Props) {
  const [view, setView] = useState<View>(focus ? "annualita" : "riparto");
  const { access, years, revision, onChange } = props;
  const views = (Object.keys(VIEWS) as View[]).filter((key) => key === "riparto" || access.canApprove);
  return <div className="space-y-6">
    <div role="tablist" aria-label="Riparto e dati" className="flex flex-wrap gap-2">
      {views.map((key) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "btn-primary" : "btn-secondary"} onClick={() => setView(key)}>{VIEWS[key]}</button>)}
    </div>
    {view === "riparto" && <RipartoDashboard access={access} years={years} revision={revision} onChange={onChange} />}
    {view === "annualita" && <YearsView {...props} focus={focus} />}
    {view === "posizioni" && <PositionsPanel access={access} revision={revision} onChange={onChange} />}
  </div>;
}

function YearsView({ access, years, revision, onChange, focus }: Props) {
  const [selected, setSelected] = useState<number | null>(focus ?? null);
  const { practices } = usePractices(access.token, revision);
  return <>
    <YearsPanel access={access} years={years} notices={countByYear(practices ?? [])} selected={selected} onSelect={setSelected} onChange={onChange} />
    {selected !== null && <YearDetail key={selected} access={access} year={selected} initial={selected === focus ? "invii" : undefined} revision={revision} onChange={onChange} />}
  </>;
}
