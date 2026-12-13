"use client";

import { useState } from "react";

import { ModuleWorkspaceHero, ModuleWorkspaceNoticeCard } from "@/components/layout/module-workspace-hero";
import { FolderIcon } from "@/components/ui/icons";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

import { PraticaDetail } from "./detail";
import { NewPratica } from "./editor";
import { ListPanel } from "./list-panel";
import { SettingsPanel } from "./settings-panel";
import type { Access } from "./shared";

export function PraticheAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  const granted = session.grantedSectionKeys;
  if (!granted.includes("ruolo.tributi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  return <PraticheWorkspace access={{
    token: session.token,
    canManage: granted.includes("ruolo.tributi.manage_status"),
    canAdmin: granted.includes("ruolo.tributi.admin"),
  }} />;
}

const SCHEDE = { elenco: "Pratiche", nuova: "Nuova pratica", parametri: "Parametri e import" };
type Scheda = keyof typeof SCHEDE;

function PraticheWorkspace({ access }: { access: Access }) {
  const [scheda, setScheda] = useState<Scheda>("elenco");
  const [aperta, setAperta] = useState<string | null>(null);
  const vai = (prossima: Scheda) => { setAperta(null); setScheda(prossima); };
  const apri = (id: string) => { setScheda("elenco"); setAperta(id); };
  return <div className="space-y-6">
    <ModuleWorkspaceHero
      compact
      badge={<><FolderIcon className="h-3.5 w-3.5" />Ruolo consortile</>}
      title="Pratiche e rateizzazioni."
      description="Calcola quanto deve un contribuente sui suoi avvisi, prepara le rate e stampa istanza, ricevuta e riepilogo."
      actions={access.canManage ? undefined : <ModuleWorkspaceNoticeCard compact tone="warning" title="Sola consultazione" description="Puoi calcolare e stampare, ma non salvare né confermare pratiche." />}
    />
    <div role="tablist" aria-label="Sezioni" className="flex flex-wrap gap-2">
      {(Object.keys(SCHEDE) as Scheda[]).map((key) => <button key={key} type="button" role="tab" aria-selected={scheda === key}
        className={scheda === key ? "btn-primary" : "btn-secondary"} onClick={() => vai(key)}>{SCHEDE[key]}</button>)}
    </div>
    {scheda === "elenco" && (aperta
      ? <PraticaDetail key={aperta} access={access} id={aperta} onClose={() => setAperta(null)} />
      : <ListPanel access={access} onOpen={apri} />)}
    {scheda === "nuova" && <NewPratica access={access} onSaved={(pratica) => apri(pratica.id)} />}
    {scheda === "parametri" && <SettingsPanel access={access} />}
  </div>;
}
