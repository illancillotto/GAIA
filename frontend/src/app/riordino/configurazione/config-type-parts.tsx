import type { Dispatch, ReactNode, SetStateAction } from "react";

type ConfigTypeForm = {
  code: string;
  label: string;
  description: string;
  sort_order: number;
  is_active: boolean;
};

type ConfigTypeItem = {
  id: string;
  code: string;
  label: string;
  is_active: boolean;
};

export function ConfigTypeFormFields<F extends ConfigTypeForm>({
  form,
  setForm,
  busy,
  createLabel,
  onCreate,
  children,
}: {
  form: F;
  setForm: Dispatch<SetStateAction<F>>;
  busy: boolean;
  createLabel: string;
  onCreate: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <input className="form-control" placeholder="Codice" value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} />
      <input className="form-control" placeholder="Etichetta" value={form.label} onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))} />
      {children}
      <textarea className="form-control min-h-24 md:col-span-2" placeholder="Descrizione" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
      <input className="form-control" type="number" placeholder="Sort order" value={form.sort_order} onChange={(event) => setForm((current) => ({ ...current, sort_order: Number(event.target.value) || 0 }))} />
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={form.is_active} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} />
        Attiva
      </label>
      <button className="btn-primary md:col-span-2" disabled={busy || !form.code.trim() || !form.label.trim()} onClick={onCreate} type="button">
        {createLabel}
      </button>
    </div>
  );
}

export function ConfigTypeRow({
  item,
  busy,
  onToggle,
  onDelete,
  children,
}: {
  item: ConfigTypeItem;
  busy: boolean;
  onToggle: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-100 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-gray-900">{item.label}</p>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{item.code}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${item.is_active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"}`}>
          {item.is_active ? "attiva" : "disattiva"}
        </span>
      </div>
      {children}
      <div className="mt-3 flex gap-2">
        <button className="btn-secondary" disabled={busy} onClick={onToggle} type="button">
          {item.is_active ? "Disattiva" : "Attiva"}
        </button>
        <button className="btn-secondary" disabled={busy} onClick={onDelete} type="button">
          Elimina
        </button>
      </div>
    </div>
  );
}
