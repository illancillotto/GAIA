"use client";

import { useMemo, useState } from "react";

import { RiordinoAppealCreateCard } from "@/components/riordino/appeals/appeal-create-card";
import { isOpenAppeal, RiordinoAppealListItem } from "@/components/riordino/appeals/appeal-list-item";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import { RiordinoStatusBadge } from "@/components/riordino/shared/status-badge";
import { resolveRiordinoAppeal } from "@/lib/riordino-api";
import { ApiError } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { RiordinoAppeal } from "@/types/riordino";

type RiordinoAppealPanelProps = {
  token: string;
  practiceId: string;
  appeals: RiordinoAppeal[];
  onUpdated: () => Promise<void>;
};

function resolveActionError(currentError: unknown, fallback: string): string {
  if (currentError instanceof ApiError && currentError.status === 409) {
    return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
  }
  return errorMessageOr(currentError, fallback);
}

export function RiordinoAppealPanel({ token, practiceId, appeals, onUpdated }: RiordinoAppealPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
  const [resolveStatuses, setResolveStatuses] = useState<Record<string, string>>({});
  const [confirmResolveAppeal, setConfirmResolveAppeal] = useState<RiordinoAppeal | null>(null);

  const openCount = useMemo(
    () => appeals.filter((appeal) => isOpenAppeal(appeal)).length,
    [appeals],
  );

  async function runAction(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (currentError) {
      setError(resolveActionError(currentError, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function resolveAppeal(appealId: string) {
    await resolveRiordinoAppeal(token, practiceId, appealId, {
      status: resolveStatuses[appealId] || "resolved_accepted",
      resolution_notes: resolveNotes[appealId] || null,
    });
    await onUpdated();
    setConfirmResolveAppeal(null);
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1.3fr_0.9fr]">
      <article className="panel-card">
        <div className="flex flex-wrap items-center gap-3">
          <p className="section-title">Ricorsi</p>
          <RiordinoStatusBadge value={openCount > 0 ? "blocked" : "completed"} />
        </div>
        <p className="section-copy mt-1">Ricorsi registrati nella Fase 1 e relativo stato di lavorazione.</p>
        <div className="mt-4 space-y-3">
          {appeals.length === 0 ? (
            <EmptyState icon={DocumentIcon} title="Nessun ricorso" description="I ricorsi registrati per la pratica compariranno qui." />
          ) : (
            appeals.map((appeal) => (
              <RiordinoAppealListItem
                key={appeal.id}
                appeal={appeal}
                busy={busy}
                resolveStatus={resolveStatuses[appeal.id]}
                resolveNote={resolveNotes[appeal.id]}
                onResolveStatusChange={(value) => setResolveStatuses((current) => ({ ...current, [appeal.id]: value }))}
                onResolveNoteChange={(value) => setResolveNotes((current) => ({ ...current, [appeal.id]: value }))}
                onResolve={() => setConfirmResolveAppeal(appeal)}
              />
            ))
          )}
        </div>
      </article>

      <RiordinoAppealCreateCard token={token} practiceId={practiceId} busy={busy} error={error} runAction={runAction} onUpdated={onUpdated} />

      <RiordinoConfirmDialog
        open={confirmResolveAppeal !== null}
        title="Risolvere il ricorso selezionato?"
        description={confirmResolveAppeal ? `Il ricorso di ${confirmResolveAppeal.appellant_name} verrà aggiornato con l'esito scelto.` : ""}
        confirmLabel="Risolvi ricorso"
        busy={busy}
        onCancel={() => setConfirmResolveAppeal(null)}
        onConfirm={() => runAction(() => resolveAppeal(confirmResolveAppeal!.id), "Impossibile risolvere il ricorso")} // Dialog renders only while confirmResolveAppeal is set.
      />
    </div>
  );
}
