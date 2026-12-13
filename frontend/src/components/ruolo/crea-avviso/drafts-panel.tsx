"use client";

import { useState } from "react";

import { readCreaAvviso, sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import type { DraftOut, DraftSummary } from "@/types/ruolo-crea-avviso";

import { Card, ErrorNote, errorMessage, euro, Table, useResource, type Access } from "./shared";

type Props = { access: Access; revision: number; currentId: string | null; onResume: (draft: DraftOut) => void; onDiscarded: (id: string) => void };

export function DraftsPanel({ access, revision, currentId, onResume, onDiscarded }: Props) {
  const drafts = useResource<DraftSummary[]>(access.token, "/bozze?status=draft", revision);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);

  async function act(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  const resume = (id: string) => act(async () => onResume(await readCreaAvviso<DraftOut>(access.token, `/bozze/${id}`)));
  const discard = (id: string) => act(async () => {
    setDiscarding(null);
    await sendCreaAvviso<DraftOut>(access.token, "DELETE", `/bozze/${id}`);
    onDiscarded(id);
  });

  return <Card title="Bozze in corso">
    <ErrorNote error={drafts.error ?? error} />
    {drafts.data?.length === 0 && <p className="text-sm text-slate-600">Nessuna bozza aperta.</p>}
    {drafts.data && drafts.data.length > 0 && <Table label="Bozze" head={["Contribuente", "Anno", "Totale", ""]}>
      {drafts.data.map((draft) => <tr key={draft.id} className={draft.id === currentId ? "bg-emerald-50" : undefined}>
        <td>{draft.display_name}<div className="text-xs text-slate-500">{draft.codice_fiscale}</div></td>
        <td>{draft.anno_tributario}</td>
        <td>{euro(draft.totale)}</td>
        <td className="space-x-2 whitespace-nowrap">
          <button type="button" className="btn-secondary" onClick={() => resume(draft.id)}>Riprendi {draft.display_name}</button>
          {access.canManage && (discarding === draft.id
            ? <button type="button" className="btn-primary" onClick={() => discard(draft.id)}>Conferma scarto</button>
            : <button type="button" className="btn-secondary" onClick={() => setDiscarding(draft.id)}>Scarta {draft.display_name}</button>)}
        </td>
      </tr>)}
    </Table>}
  </Card>;
}
