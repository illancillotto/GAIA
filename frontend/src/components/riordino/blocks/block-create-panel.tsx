import type { RiordinoBlockCreateInput, RiordinoBlockSelectionPreview } from "@/types/riordino";

export type BlockFormState = {
  title: string;
  description: string;
  municipality: string;
  selection_type: RiordinoBlockCreateInput["selection_type"];
  codice_catastale: string;
  administrative_unit: string;
  foglio: string;
  grid_code: string;
  lot_code: string;
  ade_particella_ids: string;
  parcel_refs: string;
  coordinator_user_id: string;
  operator_user_ids: string;
};

type BlockFormChange = (form: BlockFormState) => void;

type BlockFormFieldProps = {
  label: string;
  field: Exclude<keyof BlockFormState, "selection_type">;
  form: BlockFormState;
  onChange: BlockFormChange;
  multiline?: boolean;
  span?: string;
  placeholder?: string;
};

function BlockFormField({ label, field, form, onChange, multiline, span, placeholder }: BlockFormFieldProps) {
  return (
    <label className={span ? `block text-sm ${span}` : "block text-sm"}>
      <span className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">{label}</span>
      {multiline ? (
        <textarea className="mt-1 min-h-20 w-full rounded-2xl border border-gray-200 px-3 py-2" value={form[field]} onChange={(event) => onChange({ ...form, [field]: event.target.value })} placeholder={placeholder} />
      ) : (
        <input className="mt-1 w-full rounded-2xl border border-gray-200 px-3 py-2" value={form[field]} onChange={(event) => onChange({ ...form, [field]: event.target.value })} />
      )}
    </label>
  );
}

function BlockSelectionPreviewSummary({ preview }: { preview: RiordinoBlockSelectionPreview }) {
  return (
    <div className="mt-4 grid gap-3 text-sm md:grid-cols-5">
      <div className="rounded-2xl bg-white px-3 py-2"><span className="text-gray-500">Particelle</span><p className="text-xl font-semibold">{preview.parcel_count}</p></div>
      <div className="rounded-2xl bg-white px-3 py-2"><span className="text-gray-500">Allineate</span><p className="text-xl font-semibold text-emerald-700">{preview.matched_count}</p></div>
      <div className="rounded-2xl bg-white px-3 py-2"><span className="text-gray-500">Disall.</span><p className="text-xl font-semibold text-amber-700">{preview.mismatch_count}</p></div>
      <div className="rounded-2xl bg-white px-3 py-2"><span className="text-gray-500">Ambigue</span><p className="text-xl font-semibold text-orange-700">{preview.ambiguous_count}</p></div>
      <div className="rounded-2xl bg-white px-3 py-2"><span className="text-gray-500">Chiavi mancanti</span><p className="text-xl font-semibold text-red-700">{preview.sister_missing_keys_count}</p></div>
    </div>
  );
}

type BlockCreatePanelProps = {
  form: BlockFormState;
  onFormChange: BlockFormChange;
  formError: string | null;
  formBusy: "preview" | "create" | null;
  preview: RiordinoBlockSelectionPreview | null;
  onPreview: () => void;
  onSubmit: () => void;
};

export function BlockCreatePanel({ form, onFormChange, formError, formBusy, preview, onPreview, onSubmit }: BlockCreatePanelProps) {
  return (
    <div className="mb-6 rounded-[28px] border border-[#d7e3d5] bg-[#fbf8ef] p-5">
      <div className="mb-4">
        <p className="section-title">Nuovo blocco operativo</p>
        <p className="section-copy">Crea blocchi da particelle AdE per comune, foglio/lotto, lista ID AdE o riferimenti catastali.</p>
      </div>
      {formError ? <p className="mb-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</p> : null}
      <div className="grid gap-3 lg:grid-cols-3">
        <BlockFormField label="Titolo" field="title" form={form} onChange={onFormChange} />
        <BlockFormField label="Comune label" field="municipality" form={form} onChange={onFormChange} />
        <label className="block text-sm">
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Criterio</span>
          <select className="mt-1 w-full rounded-2xl border border-gray-200 px-3 py-2" value={form.selection_type} onChange={(event) => onFormChange({ ...form, selection_type: event.target.value as BlockFormState["selection_type"] })}>
            <option value="municipality">Comune</option>
            <option value="lot">Foglio / lotto</option>
            <option value="parcel_list">Lista particelle</option>
            <option value="gis_selection">Selezione GIS</option>
          </select>
        </label>
        <BlockFormField label="Codice catastale" field="codice_catastale" form={form} onChange={onFormChange} />
        <BlockFormField label="Administrative unit" field="administrative_unit" form={form} onChange={onFormChange} />
        <BlockFormField label="Foglio" field="foglio" form={form} onChange={onFormChange} />
        <BlockFormField label="Maglia" field="grid_code" form={form} onChange={onFormChange} />
        <BlockFormField label="Lotto" field="lot_code" form={form} onChange={onFormChange} />
        <BlockFormField label="ID coordinatore" field="coordinator_user_id" form={form} onChange={onFormChange} />
        <BlockFormField label="ID AdE particelle" field="ade_particella_ids" form={form} onChange={onFormChange} multiline span="lg:col-span-2" placeholder="UUID separati da virgola o spazio" />
        <BlockFormField label="Operatori" field="operator_user_ids" form={form} onChange={onFormChange} multiline placeholder="ID separati da virgola" />
        <BlockFormField label="Riferimenti particelle" field="parcel_refs" form={form} onChange={onFormChange} multiline span="lg:col-span-3" placeholder="Una riga per particella: H501;1;10" />
        <BlockFormField label="Descrizione" field="description" form={form} onChange={onFormChange} multiline span="lg:col-span-3" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary disabled:opacity-50" disabled={formBusy !== null} onClick={onPreview}>
          {formBusy === "preview" ? "Preview..." : "Preview selezione"}
        </button>
        <button type="button" className="btn-primary disabled:opacity-50" disabled={formBusy !== null} onClick={onSubmit}>
          {formBusy === "create" ? "Creazione..." : "Crea blocco"}
        </button>
      </div>
      {preview ? <BlockSelectionPreviewSummary preview={preview} /> : null}
    </div>
  );
}
