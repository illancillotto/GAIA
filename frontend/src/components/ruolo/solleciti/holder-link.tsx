"use client";

import { useState } from "react";
import { request } from "@/lib/api";
import { NoticeError, NoticePanel } from "./notice-edit-ui";
import { NoticeRecipientPicker } from "./notice-recipient-picker";
import { CUMULATIVE_API, cumulativeHeaders } from "./notice-source-picker";

/** Refusal of a notice whose tax code identifies no anagrafica: the operator can link it here. */
export const UNLINKED_HOLDER = "collegato a Utenze";

export function needsHolder(error: string): boolean {
  return error.includes(UNLINKED_HOLDER);
}

type Props = { token: string; itemId: string; onLinked: () => void };

/** Links the positions without holder to the anagrafica chosen in Utenze, then reloads the notice. */
export function HolderLink({ token, itemId, onLinked }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function link(subjectId: string) {
    setBusy(true);
    setError("");
    try {
      await request(`${CUMULATIVE_API}/avvisi/${itemId}/intestatario`, {
        method: "POST", headers: cumulativeHeaders(token), body: JSON.stringify({ subject_id: subjectId }),
      });
      onLinked();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Collegamento non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return <NoticePanel title="Collega a un'anagrafica">
    <p className="text-sm text-slate-700">Il codice fiscale dell&apos;avviso non identifica nessuna anagrafica. Cerca l&apos;intestatario in Utenze (anche con CF fittizio CODFISCASS) e collegalo: le posizioni senza intestatario passano a lui.</p>
    {busy ? <p role="status" className="text-sm text-slate-600">Collegamento in corso…</p> : <NoticeRecipientPicker token={token} onSelect={(subject) => void link(subject.id)} />}
    {error && <NoticeError>{error}</NoticeError>}
  </NoticePanel>;
}
