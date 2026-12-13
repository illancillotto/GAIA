import type { Dispatch, RefObject, SetStateAction } from "react";

export type HolidayFormState = {
  holidayDate: string;
  label: string;
  companyCode: string;
  holidayKind: "ordinary" | "suppressed" | "working_override";
};

const HOLIDAY_EDITOR_COPY =
  "Usa il bootstrap per caricare il calendario base dell'anno e aggiungi eccezioni globali o per `company_code`.";
const HOLIDAY_EDITOR_EDIT_COPY =
  "I campi sotto sono compilati dalla voce selezionata. Salva o annulla per uscire dalla modifica.";

function holidayEditorTitle(isEditing: boolean): string {
  return isEditing ? "Modifica festivita" : "Calendario festivita";
}

function holidayEditorCopy(isEditing: boolean): string {
  return isEditing ? HOLIDAY_EDITOR_EDIT_COPY : HOLIDAY_EDITOR_COPY;
}

function HolidayEditorFields(props: {
  form: HolidayFormState;
  setForm: Dispatch<SetStateAction<HolidayFormState>>;
  dateInputRef: RefObject<HTMLInputElement>;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-4">
      <label className="block text-sm font-medium text-gray-700">
        Data
        <input
          className="form-control mt-1"
          type="date"
          value={props.form.holidayDate}
          onChange={(event) => props.setForm((current) => ({ ...current, holidayDate: event.target.value }))}
          ref={props.dateInputRef}
        />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Etichetta
        <input
          className="form-control mt-1"
          value={props.form.label}
          onChange={(event) => props.setForm((current) => ({ ...current, label: event.target.value }))}
          placeholder="Es. Santo Patrono"
        />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Company code
        <input
          className="form-control mt-1"
          value={props.form.companyCode}
          onChange={(event) => props.setForm((current) => ({ ...current, companyCode: event.target.value }))}
          placeholder="Vuoto = globale"
        />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Tipo giornata
        <select
          className="form-control mt-1"
          value={props.form.holidayKind}
          onChange={(event) =>
            props.setForm((current) => ({
              ...current,
              holidayKind: event.target.value as HolidayFormState["holidayKind"],
            }))
          }
        >
          <option value="ordinary">Festivita ordinaria</option>
          <option value="suppressed">Festivita soppressa</option>
          <option value="working_override">Override lavorativo</option>
        </select>
      </label>
    </div>
  );
}

export function HolidayEditorCard(props: {
  formCardRef: RefObject<HTMLElement>;
  dateInputRef: RefObject<HTMLInputElement>;
  year: string;
  setYear: (value: string) => void;
  bootstrapping: boolean;
  onBootstrap: () => Promise<void>;
  form: HolidayFormState;
  setForm: Dispatch<SetStateAction<HolidayFormState>>;
  saving: boolean;
  isEditing: boolean;
  onSubmit: () => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <article className="panel-card scroll-mt-24 space-y-5" id="festivita-editor" ref={props.formCardRef}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="section-title">{holidayEditorTitle(props.isEditing)}</p>
          <p className="section-copy">{holidayEditorCopy(props.isEditing)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm font-medium text-gray-700">
            Anno
            <input className="form-control mt-1 w-32" value={props.year} onChange={(event) => props.setYear(event.target.value)} />
          </label>
          <button className="btn-secondary" type="button" disabled={props.bootstrapping} onClick={() => void props.onBootstrap()}>
            {props.bootstrapping ? "Bootstrap..." : "Bootstrap anno"}
          </button>
        </div>
      </div>

      <HolidayEditorFields
        form={props.form}
        setForm={props.setForm}
        dateInputRef={props.dateInputRef}
      />

      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" type="button" disabled={props.saving} onClick={() => void props.onSubmit()}>
          {props.saving ? "Salvataggio..." : props.isEditing ? "Salva modifica" : "Aggiungi voce"}
        </button>
        {props.isEditing ? (
          <button className="btn-secondary" type="button" onClick={props.onCancel}>
            Annulla modifica
          </button>
        ) : null}
      </div>
    </article>
  );
}
