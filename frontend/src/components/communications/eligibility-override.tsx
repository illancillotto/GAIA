"use client";

import { useState } from "react";
import { communications } from "@/lib/communications-api";
import type { Channel, EligibilityOverride } from "@/types/communications";

type Props = {
  token: string; sourceId: string; channel: Channel; ready: boolean;
  create: (override: EligibilityOverride) => Promise<void>;
};

export function EligibilityOverrideAction({ token, sourceId, channel, ready, create }: Props) {
  const [review, setReview] = useState<{ blockers: string[]; fingerprint: string }>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function inspect() {
    setBusy(true); setError(""); setReview(undefined); setReason("");
    try {
      setReview(await communications(token, `/ruolo/candidates/${sourceId}/override-preview?channel=${channel}`));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Verifica della deroga fallita");
    } finally { setBusy(false); }
  }

  return <fieldset className="space-y-2 rounded-lg border border-amber-300 p-3">
    <legend className="px-1 font-semibold">Deroga super admin</legend>
    <button className="btn-secondary" disabled={busy} onClick={() => void inspect()}>Verifica blocchi derogabili</button>
    {error && <p role="alert">{error}</p>}
    {review && <>
      <ul className="list-disc pl-5">{review.blockers.map((block) => <li key={block}>{block}</li>)}</ul>
      <label className="block">Motivo della deroga<textarea className="block w-full rounded border p-2" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      <button className="btn-secondary" disabled={!ready || !reason.trim()} onClick={() => void create({ reason: reason.trim(), fingerprint: review.fingerprint })}>Crea bozza in deroga</button>
    </>}
  </fieldset>;
}
