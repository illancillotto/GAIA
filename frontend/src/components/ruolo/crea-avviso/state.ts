import type { DraftIn, DraftLineOut, DraftOut, ParcelOption, SubjectOption } from "@/types/ruolo-crea-avviso";

import { toDecimalInput } from "./shared";

export type Step = "contribuente" | "anno" | "particelle" | "riepilogo";

export const STEPS: { key: Step; label: string }[] = [
  { key: "contribuente", label: "1. Contribuente" },
  { key: "anno", label: "2. Anno" },
  { key: "particelle", label: "3. Particelle" },
  { key: "riepilogo", label: "4. Riepilogo" },
];

export type LineState = {
  id: string;
  label: string;
  /** Without utenza the operator gives the indice spese fisse. */
  needsIndex: boolean;
  indice: string;
  /** Without irrigable or cadastral surface the operator gives the square metres. */
  needsSurface: boolean;
  superficie: string;
  override0648: string;
  override0985: string;
  importo0668: string;
  motivazione: string;
};

export type LinePatch = Partial<Pick<LineState, "indice" | "superficie" | "override0648" | "override0985" | "importo0668" | "motivazione">>;

export type WizardState = {
  step: Step;
  subject: SubjectOption | null;
  anno: number;
  draftId: string | null;
  lines: LineState[];
  confirmed: DraftOut | null;
};

export type WizardAction =
  | { type: "step"; step: Step }
  | { type: "subject"; subject: SubjectOption }
  | { type: "year"; anno: number }
  | { type: "add"; parcel: ParcelOption }
  | { type: "remove"; id: string }
  | { type: "update"; id: string; patch: LinePatch }
  | { type: "restore"; draft: DraftOut }
  | { type: "saved"; draft: DraftOut }
  | { type: "confirmed"; draft: DraftOut }
  | { type: "discarded"; id: string }
  | { type: "reset" };

export function initialState(year = new Date().getFullYear() - 1): WizardState {
  return { step: "contribuente", subject: null, anno: year, draftId: null, lines: [], confirmed: null };
}

export function parcelLabel(parcel: { comune_nome: string | null; foglio: string; particella: string; subalterno: string | null }): string {
  const sub = parcel.subalterno ? ` sub ${parcel.subalterno}` : "";
  return `${parcel.comune_nome ?? "Comune n.d."} — fg. ${parcel.foglio} part. ${parcel.particella}${sub}`;
}

const EMPTY_AMOUNTS = { override0648: "", override0985: "", importo0668: "", motivazione: "" };

export function lineFromParcel(parcel: ParcelOption): LineState {
  const needsIndex = parcel.utenza?.ind_spese_fisse == null;
  const needsSurface = parcel.utenza?.sup_irrigabile_mq == null && parcel.superficie_mq == null;
  return { id: parcel.cat_particella_id, label: parcelLabel(parcel), needsIndex, indice: "", needsSurface, superficie: "", ...EMPTY_AMOUNTS };
}

function changed(final: DraftLineOut["importo_0648"], calc: DraftLineOut["calc_0648"]): string {
  return Number(final) === Number(calc) ? "" : String(final);
}

export function lineFromDraft(line: DraftLineOut): LineState {
  const needsIndex = line.indice_source === "operatore";
  const needsSurface = line.superficie_source === "operatore";
  return {
    id: line.cat_particella_id,
    label: parcelLabel(line),
    needsIndex,
    indice: needsIndex ? String(line.indice_spese_fisse) : "",
    needsSurface,
    superficie: needsSurface ? String(line.sup_irrigabile_mq) : "",
    override0648: changed(line.importo_0648, line.calc_0648),
    override0985: changed(line.importo_0985, line.calc_0985),
    importo0668: Number(line.importo_0668) > 0 ? String(line.importo_0668) : "",
    motivazione: line.motivazione ?? "",
  };
}

const THOUSANDS = /^\d{1,3}(\.\d{3})+(,\d+)?$/;

/** Square metres as typed in Italian: "1.250" and "1.250,5" use the dot for thousands. */
export function toSurfaceInput(value: string): string | null {
  const clean = value.trim();
  return toDecimalInput(THOUSANDS.test(clean) ? clean.replaceAll(".", "") : clean);
}

function hasManualAmount(line: LineState): boolean {
  return [line.override0648, line.override0985, line.importo0668].some((value) => value.trim() !== "");
}

/** The reason why a line cannot be calculated yet, or null when it is complete. */
export function lineIssue(line: LineState): string | null {
  if (line.needsSurface && !line.superficie.trim()) return "Indicare la superficie irrigabile in mq: la particella non ha superficie.";
  if (line.needsIndex && !line.indice.trim()) return "Indicare l'indice spese fisse: la particella non ha utenza irrigua.";
  if (hasManualAmount(line) && line.motivazione.trim().length < 3) return "Gli importi manuali richiedono una motivazione (almeno 3 caratteri).";
  return null;
}

function lineIn(line: LineState): DraftIn["lines"][number] {
  return {
    cat_particella_id: line.id,
    indice_spese_fisse: line.needsIndex ? toDecimalInput(line.indice) : null,
    sup_irrigabile_mq: line.needsSurface ? toSurfaceInput(line.superficie) : null,
    override_0648: toDecimalInput(line.override0648),
    override_0985: toDecimalInput(line.override0985),
    importo_0668: toDecimalInput(line.importo0668),
    motivazione: line.motivazione.trim() || null,
  };
}

/** The request body, or null while the draft is incomplete. */
export function toDraftIn(state: WizardState): DraftIn | null {
  if (!state.subject || state.lines.length === 0 || state.lines.some((line) => lineIssue(line) !== null)) return null;
  return { anno_tributario: state.anno, subject_id: state.subject.subject_id, lines: state.lines.map(lineIn) };
}

function restore(draft: DraftOut): WizardState {
  const lines = draft.partite.flatMap((partita) => partita.lines.map(lineFromDraft));
  return { step: "riepilogo", subject: draft.subject, anno: draft.anno_tributario, draftId: draft.id, lines, confirmed: null };
}

function addParcel(state: WizardState, parcel: ParcelOption): WizardState {
  if (state.lines.some((line) => line.id === parcel.cat_particella_id)) return state;
  return { ...state, lines: [...state.lines, lineFromParcel(parcel)] };
}

function updateLine(state: WizardState, id: string, patch: LinePatch): WizardState {
  return { ...state, lines: state.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)) };
}

type Handlers = { [K in WizardAction["type"]]: (state: WizardState, action: Extract<WizardAction, { type: K }>) => WizardState };

const HANDLERS: Handlers = {
  step: (state, action) => ({ ...state, step: action.step }),
  subject: (state, action) => ({ ...state, subject: action.subject, step: "anno" }),
  year: (state, action) => (action.anno === state.anno ? state : { ...state, anno: action.anno, lines: [] }),
  add: (state, action) => addParcel(state, action.parcel),
  remove: (state, action) => ({ ...state, lines: state.lines.filter((line) => line.id !== action.id) }),
  update: (state, action) => updateLine(state, action.id, action.patch),
  restore: (_state, action) => restore(action.draft),
  saved: (state, action) => ({ ...state, draftId: action.draft.id }),
  confirmed: (state, action) => ({ ...state, draftId: action.draft.id, confirmed: action.draft }),
  discarded: (state, action) => (state.draftId === action.id ? { ...state, draftId: null } : state),
  reset: () => initialState(),
};

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  const handler = HANDLERS[action.type] as (state: WizardState, action: WizardAction) => WizardState;
  return handler(state, action);
}
