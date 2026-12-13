"use client";

import { useEffect, useState } from "react";
import { communications } from "@/lib/communications-api";
import { ELIGIBILITY_REASONS } from "@/components/ruolo/notice-register/eligibility-panel";
import type { Channel, EligibilityOverride } from "@/types/communications";

type Props = {
  token: string; sourceId: string; channel: Channel; ready: boolean;
  create: (override: EligibilityOverride) => Promise<void>;
};
type Review = { warnings: string[]; fingerprint: string | null };

const POSITION_PREFIX = "Sollecito non eleggibile: ";

function reasonLabel(code: string) {
  return ELIGIBILITY_REASONS[code] ?? code;
}

/** Position warnings arrive as reason codes: show the operator the register's wording. */
export function warningLabels(warning: string): string[] {
  if (!warning.startsWith(POSITION_PREFIX)) return [warning];
  return warning.slice(POSITION_PREFIX.length).split(", ").map(reasonLabel);
}

function failureMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : "Verifica degli avvisi non riuscita";
}

function confirmation(note: string, fingerprint: string): EligibilityOverride {
  return { confirmed: true, reason: note.trim() || null, fingerprint };
}

/** PEC and email stay sendable: warnings ask for an explicit confirmation, mismatches still block. */
export function DeliveryWarnings({ token, sourceId, channel, ready, create }: Props) {
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    // Each notice, channel and revision mounts its own check (see the parent's key).
    communications<Review>(token, `/ruolo/candidates/${sourceId}/override-preview?channel=${channel}`)
      .then(setReview, (failure) => setError(failureMessage(failure)));
  }, [token, sourceId, channel]);

  if (error) return <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900"><strong>Invio bloccato:</strong> {error}</p>;
  if (!review) return <p role="status" className="text-sm text-slate-600">Verifica degli avvisi in corso...</p>;
  if (!review.fingerprint || !review.warnings.length) return null;
  const fingerprint = review.fingerprint;
  return <section aria-label="Avvisi prima dell'invio" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
    <p role="alert"><strong>Attenzione:</strong> controlla questi punti prima di inviare.</p>
    <ul className="list-disc pl-5">{review.warnings.flatMap(warningLabels).map((label) => <li key={label}>{label}</li>)}</ul>
    <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Ho verificato questi punti e confermo l&apos;invio</label>
    <label className="block">Nota (facoltativa)<textarea className="block w-full rounded border bg-white p-2" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
    <button className="btn-primary" disabled={!ready || !confirmed} onClick={() => void create(confirmation(note, fingerprint))}>Crea bozza con conferma</button>
  </section>;
}
