"use client";

import { useState } from "react";

import { DocumentDetail } from "@/components/ruolo/notice-register/document-detail";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

import { DetailPanel } from "./detail-panel";
import { INITIAL_FILTERS, ListPanel, type ListState } from "./list-panel";

export function DebtorsAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  if (!session.grantedSectionKeys.includes("ruolo.tributi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  return <DebtorsWorkspace key={session.token} token={session.token} canEdit={session.grantedSectionKeys.includes("ruolo.tributi.manage_status")} />;
}

function DebtorsWorkspace({ token, canEdit }: { token: string; canEdit: boolean }) {
  const [list, setList] = useState<ListState>({ filters: INITIAL_FILTERS, page: 1 });
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [actId, setActId] = useState<string | null>(null);
  if (subjectId === null) return <ListPanel token={token} state={list} onState={setList} onSelect={setSubjectId} />;
  if (actId === null) return <div className="space-y-5">
    <button type="button" className="btn-secondary" onClick={() => setSubjectId(null)}>Torna all&apos;elenco</button>
    <DetailPanel token={token} subjectId={subjectId} onOpenAct={setActId} />
  </div>;
  return <div className="space-y-5">
    <button type="button" className="btn-secondary" onClick={() => setActId(null)}>Torna al contribuente</button>
    <DocumentDetail key={actId} token={token} documentId={actId} canEdit={canEdit} onSelect={setActId} />
  </div>;
}
