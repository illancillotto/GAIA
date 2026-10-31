import { useState } from "react";

import { createRiordinoAppeal } from "@/lib/riordino-api";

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

export type RunAppealAction = (action: () => Promise<void>, fallback: string) => Promise<void>;

type RiordinoAppealCreateCardProps = {
  token: string;
  practiceId: string;
  busy: boolean;
  error: string | null;
  runAction: RunAppealAction;
  onUpdated: () => Promise<void>;
};

export function RiordinoAppealCreateCard({ token, practiceId, busy, error, runAction, onUpdated }: RiordinoAppealCreateCardProps) {
  const [appellantName, setAppellantName] = useState("");
  const [filedAt, setFiledAt] = useState("");
  const [deadlineAt, setDeadlineAt] = useState("");
  const [commissionName, setCommissionName] = useState("");

  async function createAppeal() {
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
  }

  return (
    <article className="panel-card">
      <p className="section-title">Nuovo ricorso</p>
      <div className="mt-4 grid gap-3">
        <AppealFormField label="Ricorrente" value={appellantName} onChange={setAppellantName} />
        <AppealFormField label="Data deposito" type="date" value={filedAt} onChange={setFiledAt} />
        <AppealFormField label="Scadenza" type="date" value={deadlineAt} onChange={setDeadlineAt} />
        <AppealFormField label="Commissione" value={commissionName} onChange={setCommissionName} />
        <button className="btn-primary" disabled={busy || !appellantName.trim() || !filedAt} onClick={() => void runAction(createAppeal, "Impossibile creare il ricorso")} type="button">
          Crea ricorso
        </button>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    </article>
  );
}
