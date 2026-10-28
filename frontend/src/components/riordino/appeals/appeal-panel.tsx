"use client";

import { useMemo, useState } from "react";

import { isOpenAppeal, RiordinoAppealListItem } from "@/components/riordino/appeals/appeal-list-item";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import { RiordinoStatusBadge } from "@/components/riordino/shared/status-badge";
import { createRiordinoAppeal, resolveRiordinoAppeal } from "@/lib/riordino-api";
import { ApiError } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { RiordinoAppeal } from "@/types/riordino";

type RiordinoAppealPanelProps = {
  token: string;
  practiceId: string;
  appeals: RiordinoAppeal[];
  onUpdated: () => Promise<void>;
};

type AppealFormFieldProps = {
  label: string;
  type?: "date";
  value: string;
  onChange: (value: string) => void;
};

function AppealFormField({ label, type, value, onChange }: AppealFormFieldProps) {
  return (
    <label className="text-sm text-gray-600">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-widest text-gray-400">{label}</span>
      <input className="form-control" type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function resolveActionError(currentError: unknown, fallback: string): string {
  if (currentError instanceof ApiError && currentError.status === 409) {
    return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
  }
  return errorMessageOr(currentError, fallback);
}

export function RiordinoAppealPanel({ token, practiceId, appeals, onUpdated }: RiordinoAppealPanelProps) {
  const [appellantName, setAppellantName] = useState("");
  const [filedAt, setFiledAt] = useState("");
  const [deadlineAt, setDeadlineAt] = useState("");
  const [commissionName, setCommissionName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
  const [resolveStatuses, setResolveStatuses] = useState<Record<string, string>>({});
  const [confirmResolveAppeal, setConfirmResolveAppeal] = useState<RiordinoAppeal | null>(null);

  const openCount = useMemo(
    () => appeals.filter((appeal) => isOpenAppeal(appeal)).length,
    [appeals],
  );

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      await createRiordinoAppeal(token, practiceId, {
        appellant_name: appellantName,
        filed_at: filedAt,
        deadline_at: deadlineAt || null,
        commission_name: commissionName || null,
      });
      setAppellantName("");
      setFiledAt("");
      setDeadlineAt("");
      setCommissionName("");
      await onUpdated();
    } catch (currentError) {
      setError(resolveActionError(currentError, "Impossibile creare il ricorso"));
    } finally {
      setBusy(false);
    }
  }

  async function handleResolve(appealId: string) {
    setBusy(true);
    setError(null);
    try {
      await resolveRiordinoAppeal(token, practiceId, appealId, {
        status: resolveStatuses[appealId] || "resolved_accepted",
        resolution_notes: resolveNotes[appealId] || null,
      });
      await onUpdated();
      setConfirmResolveAppeal(null);
    } catch (currentError) {
      setError(resolveActionError(currentError, "Impossibile risolvere il ricorso"));
    } finally {
      setBusy(false);
    }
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

      <article className="panel-card">
        <p className="section-title">Nuovo ricorso</p>
        <div className="mt-4 grid gap-3">
          <AppealFormField label="Ricorrente" value={appellantName} onChange={setAppellantName} />
          <AppealFormField label="Data deposito" type="date" value={filedAt} onChange={setFiledAt} />
          <AppealFormField label="Scadenza" type="date" value={deadlineAt} onChange={setDeadlineAt} />
          <AppealFormField label="Commissione" value={commissionName} onChange={setCommissionName} />
          <button className="btn-primary" disabled={busy || !appellantName.trim() || !filedAt} onClick={() => void handleCreate()} type="button">
            Crea ricorso
          </button>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>
      </article>

      <RiordinoConfirmDialog
        open={confirmResolveAppeal !== null}
        title="Risolvere il ricorso selezionato?"
        description={confirmResolveAppeal ? `Il ricorso di ${confirmResolveAppeal.appellant_name} verrà aggiornato con l'esito scelto.` : ""}
        confirmLabel="Risolvi ricorso"
        busy={busy}
        onCancel={() => setConfirmResolveAppeal(null)}
        onConfirm={() => handleResolve(confirmResolveAppeal!.id)} // Dialog renders only while confirmResolveAppeal is set.
      />
    </div>
  );
}
