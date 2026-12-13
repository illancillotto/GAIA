import type { Dispatch, SetStateAction } from "react";

export type AdjustmentFormState = {
  id: string | null;
  adjustmentDate: string;
  kind: "credit" | "debit" | "liquidation" | "correction";
  deltaHours: string;
  reason: string;
  note: string;
};

export function AdjustmentFormFields({
  form,
  setForm,
}: {
  form: AdjustmentFormState;
  setForm: Dispatch<SetStateAction<AdjustmentFormState>>;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="block text-sm font-medium text-gray-700">
        Data
        <input className="form-control mt-1" type="date" value={form.adjustmentDate} onChange={(event) => setForm((current) => ({ ...current, adjustmentDate: event.target.value }))} />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Tipo
        <select className="form-control mt-1" value={form.kind} onChange={(event) => setForm((current) => ({ ...current, kind: event.target.value as AdjustmentFormState["kind"] }))}>
          <option value="credit">Carico</option>
          <option value="debit">Scarico</option>
          <option value="liquidation">Liquidazione</option>
          <option value="correction">Correzione</option>
        </select>
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Ore
        <input className="form-control mt-1" value={form.deltaHours} onChange={(event) => setForm((current) => ({ ...current, deltaHours: event.target.value }))} placeholder="Es. 3.5 oppure -1.25 per correzione" />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Motivo
        <input className="form-control mt-1" value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} placeholder="Es. Liquidazione straordinario aprile" />
      </label>
      <label className="block text-sm font-medium text-gray-700 md:col-span-2">
        Nota
        <textarea className="form-control mt-1 min-h-24" value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} />
      </label>
    </div>
  );
}
