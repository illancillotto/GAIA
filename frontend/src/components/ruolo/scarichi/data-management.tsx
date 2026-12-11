"use client";

import { useState } from "react";

import type { ScarichiYear } from "@/types/ruolo-scarichi";
import { PositionsPanel } from "./positions-panel";
import type { Access } from "./shared";
import { YearDetail } from "./year-detail";
import { YearsPanel } from "./years-panel";

const VIEWS = { annualita: "Annualità", posizioni: "Posizioni pluriennali" };
type View = keyof typeof VIEWS;
type Props = { access: Access; years?: ScarichiYear[]; revision: number; onChange: () => void };

/** Source data behind the riparto, apart from the everyday path of the notices. */
export function DataManagement(props: Props) {
  const [view, setView] = useState<View>("annualita");
  const { access, revision, onChange } = props;
  return <div className="space-y-6">
    <p className="text-sm text-slate-600">Dati di base del riparto: importazioni, superfici, indici, contribuenti, allegati e importi già richiesti. Per testi e bozze usa «Prepara gli avvisi».</p>
    <div role="tablist" aria-label="Gestione dati" className="flex flex-wrap gap-2">
      {(Object.keys(VIEWS) as View[]).map((key) => <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? "btn-primary" : "btn-secondary"} onClick={() => setView(key)}>{VIEWS[key]}</button>)}
    </div>
    {view === "annualita" ? <YearsView {...props} /> : <PositionsPanel access={access} revision={revision} onChange={onChange} />}
  </div>;
}

function YearsView({ access, years, revision, onChange }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  return <>
    {years && <YearsPanel access={access} years={years} selected={selected} onSelect={setSelected} onChange={onChange} />}
    {selected !== null && <YearDetail key={selected} access={access} year={selected} revision={revision} onChange={onChange} />}
  </>;
}
