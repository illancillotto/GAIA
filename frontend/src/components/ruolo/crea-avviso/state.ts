import type {
  ChangeStatus,
  Decimal,
  DistrictChangeRef,
  DistrictSource,
  DraftIn,
  DraftLineOut,
  DraftOut,
  ParcelOption,
  SubjectOption,
} from "@/types/ruolo-crea-avviso";

import { decimal, toDecimalInput } from "./shared";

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
  /** District and index as found by GAIA; the operator names the district when nobody knows it. */
  districtNote: string;
  needsDistrict: boolean;
  /** Districts of that ruolo when they are several: the operator picks among them. */
  distrettiRuolo: string[];
  annoRuolo: number | null;
  distretto: string;
  /** Without irrigable or cadastral surface the operator gives the square metres. */
  needsSurface: boolean;
  superficie: string;
  /** Crop watered on the parcel: without it 0668 is not due. */
  coltura: string;
  secondaColtura: boolean;
  /** Empty when the whole surface is irrigated. */
  supIrrigata: string;
  override0648: string;
  override0985: string;
  importo0668: string;
  motivazione: string;
};

export type LinePatch = Partial<Pick<LineState, "distretto" | "superficie" | "coltura" | "secondaColtura" | "supIrrigata" | "override0648" | "override0985" | "importo0668" | "motivazione">>;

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

const DISTRICT_ORIGIN: Record<DistrictSource, string> = {
  utenza: "dall'utenza irrigua dell'anno",
  catasto: "dal catasto",
  ruolo: "dall'ultimo ruolo della particella",
  operatore: "indicato dall'operatore",
};

type DistrictTrace = Pick<ParcelOption, "distretto_source" | "distretto_anno" | "distretto_attuale" | "cambio_distretto">;

function districtOrigin({ distretto_source: source, distretto_anno: year }: DistrictTrace): string {
  if (source === null) return "";
  return source === "ruolo" && year !== null ? ` dal ruolo ${year}` : ` ${DISTRICT_ORIGIN[source]}`;
}

const CHANGE_STATUS: Record<ChangeStatus, string> = {
  da_confermare: "da confermare",
  confermata: "confermato dall'ufficio",
  scartata: "scartato dall'ufficio",
};

/** "Cambio di distretto: 8 fino al 2018, 35 dal 2019 (da confermare)." */
export function changeNote(change: DistrictChangeRef | null | undefined): string {
  if (!change) return "";
  const after = change.anno_a === null ? "in GAIA oggi" : `dal ${change.anno_a}`;
  return `Cambio di distretto: ${change.distretto_da} fino al ${change.anno_da}, ${change.distretto_a} ${after} (${CHANGE_STATUS[change.stato]}).`;
}

export function districtNote(code: string | null, trace: DistrictTrace, index: Decimal | null): string {
  if (!code) return "";
  const current = trace.distretto_attuale ? ` Oggi in GAIA è il ${trace.distretto_attuale}.` : "";
  const change = changeNote(trace.cambio_distretto);
  return `Distretto ${code}${districtOrigin(trace)}, indice ${decimal(index, 4)}.${current}${change ? ` ${change}` : ""}`;
}

const EMPTY_AMOUNTS = { override0648: "", override0985: "", importo0668: "", motivazione: "" };
const NO_CROP = { coltura: "", secondaColtura: false, supIrrigata: "" };

export function lineFromParcel(parcel: ParcelOption): LineState {
  const needsSurface = parcel.utenza?.sup_irrigabile_mq == null && parcel.superficie_mq == null;
  return {
    id: parcel.cat_particella_id,
    label: parcelLabel(parcel),
    districtNote: districtNote(parcel.distretto, parcel, parcel.utenza?.ind_spese_fisse ?? parcel.indice_distretto),
    needsDistrict: parcel.distretto === null,
    distrettiRuolo: parcel.distretti_ruolo,
    annoRuolo: parcel.distretto_anno,
    distretto: "",
    needsSurface,
    superficie: "",
    ...NO_CROP,
    ...EMPTY_AMOUNTS,
  };
}

function cropFromDraft(line: DraftLineOut): Pick<LineState, "coltura" | "secondaColtura" | "supIrrigata"> {
  if (line.coltura === null) return NO_CROP;
  const whole = Number(line.sup_irrigata_mq) === Number(line.sup_irrigabile_mq);
  return { coltura: line.coltura, secondaColtura: line.seconda_coltura, supIrrigata: whole ? "" : String(line.sup_irrigata_mq) };
}

function changed(final: DraftLineOut["importo_0648"], calc: DraftLineOut["calc_0648"]): string {
  return Number(final) === Number(calc) ? "" : String(final);
}

export function lineFromDraft(line: DraftLineOut): LineState {
  const needsDistrict = line.distretto_source === "operatore";
  const needsSurface = line.superficie_source === "operatore";
  return {
    id: line.cat_particella_id,
    label: parcelLabel(line),
    districtNote: districtNote(line.num_distretto, line, line.indice_spese_fisse),
    needsDistrict,
    distrettiRuolo: line.distretti_ruolo,
    annoRuolo: line.distretto_anno,
    distretto: needsDistrict ? String(line.num_distretto) : "",
    needsSurface,
    superficie: needsSurface ? String(line.sup_irrigabile_mq) : "",
    ...cropFromDraft(line),
    override0648: changed(line.importo_0648, line.calc_0648),
    override0985: changed(line.importo_0985, line.calc_0985),
    importo0668: changed(line.importo_0668, line.calc_0668),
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

function districtIssue(line: LineState): string {
  if (line.distrettiRuolo.length === 0) return "Indicare il distretto irriguo: la particella non ne ha uno registrato.";
  return `Scegliere il distretto irriguo: nel ruolo ${line.annoRuolo} la particella ne ha più di uno (${line.distrettiRuolo.join(", ")}).`;
}

/** The reason why a line cannot be calculated yet, or null when it is complete. */
export function lineIssue(line: LineState): string | null {
  if (line.needsSurface && !line.superficie.trim()) return "Indicare la superficie irrigabile in mq: la particella non ha superficie.";
  if (line.needsDistrict && !line.distretto) return districtIssue(line);
  if (hasManualAmount(line) && line.motivazione.trim().length < 3) return "Gli importi manuali richiedono una motivazione (almeno 3 caratteri).";
  return null;
}

function cropIn(line: LineState): Partial<DraftIn["lines"][number]> {
  if (!line.coltura) return { coltura: null, seconda_coltura: false, sup_irrigata_mq: null };
  return { coltura: line.coltura, seconda_coltura: line.secondaColtura, sup_irrigata_mq: toSurfaceInput(line.supIrrigata) };
}

function lineIn(line: LineState): DraftIn["lines"][number] {
  return {
    cat_particella_id: line.id,
    distretto: line.needsDistrict ? line.distretto : null,
    sup_irrigabile_mq: line.needsSurface ? toSurfaceInput(line.superficie) : null,
    ...cropIn(line),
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
