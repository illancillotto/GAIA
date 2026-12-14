"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { DocumentDetail } from "@/components/ruolo/notice-register/document-detail";
import { useDialog } from "@/components/ruolo/scarichi/notice-preview";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

import { DetailPanel } from "./detail-panel";
import { INITIAL_FILTERS, ListPanel, type ListState } from "./list-panel";

/** The list of debtors, or one debtor's own page when a subject is given. */
export function DebtorsAccess({ subjectId }: { subjectId?: string }) {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  if (!session.grantedSectionKeys.includes("ruolo.tributi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  const canEdit = session.grantedSectionKeys.includes("ruolo.tributi.manage_status");
  if (subjectId) return <div className="space-y-5">
    <Link className="btn-secondary" href="/ruolo/morosi">Torna all&apos;elenco</Link>
    <DebtorView key={`${session.token}:${subjectId}`} token={session.token} subjectId={subjectId} canEdit={canEdit} />
  </div>;
  return <DebtorsWorkspace key={session.token} token={session.token} canEdit={canEdit} />;
}

/** A debtor with its acts: an opened act takes the debtor's place until the operator goes back. */
function DebtorView({ token, subjectId, canEdit }: { token: string; subjectId: string; canEdit: boolean }) {
  const [actId, setActId] = useState<string | null>(null);
  if (actId === null) return <DetailPanel token={token} subjectId={subjectId} onOpenAct={setActId} />;
  return <div className="space-y-5">
    <button type="button" className="btn-secondary" onClick={() => setActId(null)}>Torna al contribuente</button>
    <DocumentDetail key={actId} token={token} documentId={actId} canEdit={canEdit} onSelect={setActId} />
  </div>;
}

function DebtorModal({ token, subjectId, canEdit, onClose }: { token: string; subjectId: string; canEdit: boolean; onClose: () => void }) {
  useDialog(onClose);
  return <div className="fixed inset-0 z-[70] !mt-0 flex items-center justify-center bg-black/45 p-2 sm:p-4">
    <div role="dialog" aria-modal="true" aria-label="Scheda contribuente" className="flex h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-[22px] border border-gray-200 bg-white shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
        <p className="section-title">Scheda contribuente</p>
        <div className="flex items-center gap-2">
          <Link className="btn-secondary" href={`/ruolo/morosi/${subjectId}`} target="_blank">Apri pagina</Link>
          <button type="button" className="btn-primary" autoFocus onClick={onClose}>Chiudi</button>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto bg-[#f7f9f6] p-4 sm:p-5">
        <DebtorView token={token} subjectId={subjectId} canEdit={canEdit} />
      </div>
    </div>
  </div>;
}

function DebtorsWorkspace({ token, canEdit }: { token: string; canEdit: boolean }) {
  const [list, setList] = useState<ListState>({ filters: INITIAL_FILTERS, page: 1 });
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const close = useCallback(() => setSubjectId(null), []);
  return <>
    <ListPanel token={token} state={list} onState={setList} onSelect={setSubjectId} />
    {subjectId !== null && <DebtorModal token={token} subjectId={subjectId} canEdit={canEdit} onClose={close} />}
  </>;
}
