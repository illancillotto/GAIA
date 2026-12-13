"use client";

import { useCallback, useEffect, useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { PayerCategory, RunPayer, ScarichiRun, ScarichiYear, SimulatedPayer, Simulation } from "@/types/ruolo-scarichi";
import { ErrorNote, euro, message, squareMetres, useCommand, useResource, type Access } from "./shared";

export const DASHBOARD_YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
const DELAY = 400;
const TONES = {
  idle: "bg-slate-100 text-slate-700", warn: "bg-amber-100 text-amber-900", info: "bg-sky-100 text-sky-900", done: "bg-emerald-100 text-emerald-900",
};

/** "767.666,64", "767666,64" or "767666.64" become "767666.64"; anything else is not an amount. */
export function parseAmount(text: string): string | null {
  const clean = text.replace(/[€\s]/g, "");
  const normal = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  return /^\d+(\.\d{1,2})?$/.test(normal) && Number(normal) > 0 ? normal : null;
}

function italian(value: string | null): string {
  return value === null ? "" : Number(value).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
}

const PUBLIC_BODY = /^(ministero|regione|provincia|prefettura|consorzio industriale|unione dei comuni|azienda sanitaria|asl|agenzia|universit|camera di commercio)/i;

/** Only a proposal from the name: the operator confirms every choice. */
export function proposedCategory(name: string): PayerCategory {
  const clean = name.trim();
  if (/^comune\b/i.test(clean)) return "comune";
  return PUBLIC_BODY.test(clean) ? "ente" : "privato";
}

const CATEGORIES: [PayerCategory, string][] = [["comune", "Comune"], ["ente", "Ente"], ["privato", "Privato"]];

function Tip({ text }: { text: string }) {
  return <span role="img" aria-label={text} title={text} className="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-600">i</span>;
}

type Status = { label: string; tone: keyof typeof TONES; tip: string };

export function yearStatus(row: ScarichiYear): Status {
  const approved = row.runs.find((run) => run.id === row.approved_run_id);
  if (row.areas === 0) return { label: "Dati mancanti", tone: "idle", tip: "Nessuna superficie: carica l'Excel da Gestione dati, Annualità." };
  if (row.unverified > 0) return { label: `${row.unverified} da verificare`, tone: "warn", tip: "Superfici o indici copiati o modificati: vanno segnati come verificati prima dell'approvazione." };
  if (row.scope === "private" && row.unclassified > 0) return { label: `${row.unclassified} da classificare`, tone: "warn", tip: "Indica nel dettaglio chi è Comune, altro ente o privato." };
  if (approved) return { label: `Approvato v${approved.version}`, tone: "done", tip: "Il riparto approvato è la base degli avvisi." };
  if (row.runs[0]?.status === "calculated") return { label: `Calcolato v${row.runs[0].version}`, tone: "info", tip: "Riparto salvato, da approvare." };
  return { label: "Da calcolare", tone: "idle", tip: "Scrivi la cifra, fonte e atto, poi calcola." };
}

export function RipartoDashboard({ access, years, revision, onChange }: { access: Access; years: ScarichiYear[]; revision: number; onChange: () => void }) {
  const command = useCommand(onChange);
  const [selected, setSelected] = useState<number | null>(null);
  const [previews, setPreviews] = useState<Record<number, Simulation>>({});
  const remember = useCallback((year: number, data: Simulation) => setPreviews((current) => ({ ...current, [year]: data })), []);
  const known = new Map(years.map((row) => [row.year, row]));
  const missing = DASHBOARD_YEARS.filter((year) => !known.has(year));
  const current = selected === null ? undefined : known.get(selected);
  const prepare = () => void command.run(async () => {
    for (const year of missing) await sendScarichi(access.token, "POST", "/years", { year });
  });
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-600">Scrivi la cifra da ripartire: le quote si aggiornano mentre digiti. Clicca un anno per il dettaglio dei soggetti.</p>
      {access.canManage && missing.length > 0 && <button type="button" className="btn-primary" disabled={command.busy} onClick={prepare}>Predisponi {missing.join(", ")}</button>}
    </div>
    <ErrorNote error={command.error} />
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {DASHBOARD_YEARS.map((year) => {
        const row = known.get(year);
        if (!row) return <p key={year} className="rounded-2xl border border-dashed border-slate-300 p-4 text-sm text-slate-500"><strong className="block text-lg text-slate-700">{year}</strong>Annualità non predisposta</p>;
        return <YearTile key={`${year}-${revision}`} access={access} row={row} selected={year === selected} onSelect={() => setSelected(year)} onPreview={remember} onChange={onChange} />;
      })}
    </div>
    {current && <PayersDetail key={current.year} access={access} row={current} preview={previews[current.year] ?? null} revision={revision} onChange={onChange} />}
  </div>;
}

function usePreview(access: Access, row: ScarichiYear, value: string | null, onPreview: (year: number, data: Simulation) => void) {
  const [state, setState] = useState<{ data: Simulation | null; error: string | null }>({ data: null, error: null });
  const ready = access.canManage && row.areas > 0 && value !== null;
  useEffect(() => {
    if (!ready) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      sendScarichi<Simulation>(access.token, "POST", `/years/${row.year}/simulate`, { amount: value }).then(
        (data) => { if (active) { setState({ data, error: null }); onPreview(row.year, data); } },
        (error: unknown) => { if (active) setState({ data: null, error: message(error) }); },
      );
    }, DELAY);
    return () => { active = false; clearTimeout(timer); };
  }, [ready, access.token, row.year, value, onPreview]);
  return ready ? state : { data: null, error: null };
}

type TileProps = { access: Access; row: ScarichiYear; selected: boolean; onSelect: () => void; onPreview: (year: number, data: Simulation) => void; onChange: () => void };

type Form = ReturnType<typeof useTileForm>;

/** Amount, source and act typed in a tile; saved only together with a calculation. */
function useTileForm(access: Access, row: ScarichiYear, onChange: () => void) {
  const command = useCommand(onChange);
  const [text, setText] = useState(italian(row.amount));
  const [source, setSource] = useState(row.amount_source ?? "");
  const [act, setAct] = useState(row.act_reference ?? "");
  const value = parseAmount(text);
  const editable = access.canApprove && !row.closed;
  const dirty = Number(value) !== Number(row.amount) || source.trim() !== (row.amount_source ?? "") || act.trim() !== (row.act_reference ?? "");
  const send = (method: "POST" | "PATCH", path: string, body: unknown) => sendScarichi<{ items: { error: string | null }[] }>(access.token, method, path, body);
  const calculate = () => void command.run(async () => {
    if (editable && dirty) await send("PATCH", `/years/${row.year}`, { amount: value, amount_source: source.trim() || null, act_reference: act.trim() || null, reason: "Dashboard riparto: importo e atti" });
    const [outcome] = (await send("POST", "/runs", { years: [row.year] })).items;
    if (outcome.error) throw new Error(outcome.error);
  });
  return { command, text, setText, source, setSource, act, setAct, value, editable, dirty, send, calculate };
}

function YearTile({ access, row, selected, onSelect, onPreview, onChange }: TileProps) {
  const form = useTileForm(access, row, onChange);
  const preview = usePreview(access, row, form.value, onPreview);
  const invalid = !preview.data && form.text.trim() !== "" && form.value === null;
  return <article aria-label={`Annualità ${row.year}`} onClick={onSelect} className={`space-y-3 rounded-2xl border bg-white p-4 shadow-sm ${selected ? "border-[#1d4e35] ring-2 ring-[#1d4e35]/30" : "border-slate-200"}`}>
    <TileHeader row={row} onSelect={onSelect} />
    <label className="block text-xs font-medium text-slate-600">Cifra da ripartire (€)<Tip text="Importo complessivo dell'anno. Si accettano 767.666,64 o 767666.64." />
      <input aria-label={`Cifra da ripartire ${row.year}`} inputMode="decimal" value={form.text} disabled={!access.canManage || row.areas === 0} onChange={(event) => form.setText(event.target.value)} placeholder="es. 767.666,64" className="form-control mt-1 text-lg font-semibold" />
    </label>
    <Figures preview={preview.data} row={row} />
    <ErrorNote error={preview.error ?? (invalid ? "Importo non valido" : null)} />
    {form.editable && <SourceFields year={row.year} form={form} />}
    <ErrorNote error={form.command.error} />
    <TileActions access={access} row={row} form={form} />
  </article>;
}

function TileHeader({ row, onSelect }: { row: ScarichiYear; onSelect: () => void }) {
  const status = yearStatus(row);
  return <header className="flex flex-wrap items-center gap-2">
    <button type="button" className="text-xl font-semibold text-slate-900" onClick={onSelect}>{row.year}</button>
    <span className={`rounded-full px-2 py-0.5 text-xs ${TONES[status.tone]}`} title={status.tip}>{status.label}</span>
    {row.scope === "private" && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-900">Solo privati<Tip text="Il riparto si calcola su tutti i soggetti; si chiede la quota ai soli privati." /></span>}
  </header>;
}

function SourceFields({ year, form }: { year: number; form: Form }) {
  return <div className="grid grid-cols-2 gap-2">
    <label className="text-xs text-slate-600">Fonte<Tip text="Da dove viene la cifra (es. rendiconto, delibera). Serve per approvare." /><input aria-label={`Fonte ${year}`} value={form.source} onChange={(event) => form.setSource(event.target.value)} className="form-control mt-1 text-sm" /></label>
    <label className="text-xs text-slate-600">Atto<Tip text="Atto che stabilisce la cifra da ripartire. Serve per approvare." /><input aria-label={`Atto ${year}`} value={form.act} onChange={(event) => form.setAct(event.target.value)} className="form-control mt-1 text-sm" /></label>
  </div>;
}

function TileActions({ access, row, form }: { access: Access; row: ScarichiYear; form: Form }) {
  const { command, editable, dirty, send } = form;
  const latest = row.runs[0];
  const approvable = editable && !dirty && latest?.status === "calculated";
  return <div className="flex flex-wrap gap-2">
    {access.canManage && row.areas > 0 && <button type="button" className="btn-primary" disabled={command.busy || form.value === null} onClick={form.calculate}>{editable && dirty ? "Salva e calcola" : "Calcola"}</button>}
    {approvable && <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => send("POST", `/runs/${latest.id}/approve`, { reason: "Dashboard riparto: approvato" }))}>Approva v{latest.version}</button>}
    {editable && row.unverified > 0 && <button type="button" className="btn-secondary" title="Conferma che superfici e indici sono corretti" disabled={command.busy} onClick={() => void command.run(() => send("POST", `/years/${row.year}/verify`, { reason: "Dashboard riparto: dati controllati" }))}>Segna verificati</button>}
    {editable && <label className="ml-auto inline-flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={row.scope === "private"} disabled={command.busy} onChange={(event) => void command.run(() => send("PATCH", `/years/${row.year}`, { scope: event.target.checked ? "private" : "all", reason: "Dashboard riparto: soggetti da riscuotere" }))} />Solo privati</label>}
  </div>;
}

function Figures({ preview, row }: { preview: Simulation | null; row: ScarichiYear }) {
  if (!preview) {
    const approved = row.runs.find((run) => run.id === row.approved_run_id);
    return <p className="text-sm text-slate-600">{approved ? <>Approvati <strong>{euro(approved.allocated)}</strong></> : `${row.payers} soggetti · ${squareMetres(row.surface)}`}</p>;
  }
  const charged = preview.payers.filter((payer) => preview.scope === "all" || payer.private).length;
  const tip = `Ripartiti ${euro(preview.allocated)} su ${euro(preview.amount)}; residuo di arrotondamento ${euro(preview.residual)}.`;
  return <dl className="grid grid-cols-2 gap-x-3 text-sm">
    <dt className="text-slate-500">Da richiedere<Tip text={tip} /></dt><dd className="text-right text-lg font-semibold text-slate-900">{euro(preview.charged)}</dd>
    <dt className="text-slate-500">Soggetti</dt><dd className="text-right">{charged} su {preview.payers.length}</dd>
    {preview.scope === "private" && <><dt className="text-slate-500">Quota pubblici<Tip text="Parte della cifra che spetta ai soggetti pubblici: in quest'anno non si richiede." /></dt><dd className="text-right">{euro(String(Number(preview.allocated) - Number(preview.charged)))}</dd></>}
  </dl>;
}

type DetailProps = { access: Access; row: ScarichiYear; preview: Simulation | null; revision: number; onChange: () => void };

function PayersDetail({ access, row, preview, revision, onChange }: DetailProps) {
  return <section aria-label={`Dettaglio ${row.year}`} className="space-y-3 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
    <h2 className="text-lg font-semibold text-slate-900">Soggetti {row.year}</h2>
    {preview && <PayerList access={access} row={row} payers={preview.payers} total={preview.weighted_total} onChange={onChange} />}
    {!preview && row.approved_run_id && <ApprovedList access={access} row={row} id={row.approved_run_id} revision={revision} onChange={onChange} />}
    {!preview && !row.approved_run_id && <p className="text-sm text-slate-600">Scrivi la cifra da ripartire per vedere le quote.</p>}
  </section>;
}

function ApprovedList({ access, row, id, revision, onChange }: { access: Access; row: ScarichiYear; id: string; revision: number; onChange: () => void }) {
  const { data, error } = useResource<ScarichiRun>(access.token, `/runs/${id}`, revision);
  if (!data) return <ErrorNote error={error} />;
  const total = String(data.payers.reduce((sum, payer) => sum + Number(payer.weighted), 0));
  return <PayerList access={access} row={row} payers={data.payers} total={total} onChange={onChange} />;
}

type ListProps = { access: Access; row: ScarichiYear; payers: AnyPayer[]; total: string; onChange: () => void };

type AnyPayer = RunPayer | SimulatedPayer;

const knownClass = (payer: AnyPayer) => payer.category ?? null;

/** Comune, ente or privato: saved choices, the operator's changes, otherwise GAIA's proposal. */
function useClassification(payers: AnyPayer[]) {
  const [choice, setChoice] = useState<Record<string, PayerCategory>>({});
  const effective = (payer: AnyPayer) => choice[payer.tax_code] ?? knownClass(payer) ?? proposedCategory(payer.name);
  const changed = (payer: AnyPayer) => payer.tax_code in choice && choice[payer.tax_code] !== knownClass(payer);
  const pending = payers.filter((payer) => knownClass(payer) === null || changed(payer));
  const proposed = (payer: AnyPayer) => knownClass(payer) === null && !(payer.tax_code in choice);
  const pick = (code: string, value: PayerCategory) => setChoice((current) => ({ ...current, [code]: value }));
  return { effective, pending, proposed, pick };
}

function visible(payers: AnyPayer[], filter: string): AnyPayer[] {
  const needle = filter.trim().toLowerCase();
  return payers.filter((payer) => !needle || `${payer.name} ${payer.tax_code}`.toLowerCase().includes(needle)).sort((a, b) => Number(b.amount) - Number(a.amount));
}

function PayerList({ access, row, payers, total, onChange }: ListProps) {
  const command = useCommand(onChange);
  const [filter, setFilter] = useState("");
  const classes = useClassification(payers);
  const { pending } = classes;
  const save = () => void command.run(() => sendScarichi(access.token, "PUT", `/years/${row.year}/classification`, { reason: "Dashboard riparto: Comuni, enti e privati", items: pending.map((payer) => ({ tax_code: payer.tax_code, category: classes.effective(payer) })) }));
  const editable = access.canApprove && !row.closed;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <input aria-label="Cerca soggetto" placeholder="Cerca nome o codice fiscale" value={filter} onChange={(event) => setFilter(event.target.value)} className="form-control w-64" />
      {editable && pending.length > 0 && <button type="button" className="btn-primary" disabled={command.busy} onClick={save}>Salva classificazione ({pending.length})</button>}
      <span className="text-xs text-slate-500">La classe sceglie il testo dell&apos;avviso e vale anche per gli altri anni ancora da classificare. In corsivo le proposte di GAIA, da confermare.</span>
    </div>
    <ErrorNote error={command.error} />
    <div className="max-h-[55vh] overflow-auto"><table className="data-table table-scroll">
      <thead><tr><th scope="col">Soggetto</th><th scope="col">Comune / ente / privato</th><th scope="col">Superficie</th><th scope="col">Peso</th><th scope="col">Quota</th></tr></thead>
      <tbody>{visible(payers, filter).map((payer) => <PayerRow key={payer.tax_code} payer={payer} total={total} privateOnly={row.scope === "private"} enabled={editable} classes={classes} />)}</tbody>
    </table></div>
  </div>;
}

type RowProps = { payer: AnyPayer; total: string; privateOnly: boolean; enabled: boolean; classes: ReturnType<typeof useClassification> };

function PayerRow({ payer, total, privateOnly, enabled, classes }: RowProps) {
  const skipped = privateOnly && classes.effective(payer) !== "privato";
  return <tr className={skipped ? "text-slate-400" : ""}>
    <td>{payer.name}<br /><small>{payer.tax_code}</small></td>
    <td><Choice payer={payer} value={classes.effective(payer)} proposed={classes.proposed(payer)} enabled={enabled} onPick={(value) => classes.pick(payer.tax_code, value)} /></td>
    <td>{squareMetres(payer.surface)}</td>
    <td>{(Number(payer.weighted) * 100 / Number(total)).toLocaleString("it-IT", { maximumFractionDigits: 2 })}%</td>
    <td>{euro(payer.amount)}{skipped && <small className="block">non richiesta</small>}</td>
  </tr>;
}

function Choice({ payer, value, proposed, enabled, onPick }: { payer: RunPayer; value: PayerCategory; proposed: boolean; enabled: boolean; onPick: (value: PayerCategory) => void }) {
  return <span role="group" aria-label={`Classe di ${payer.name}`} title={proposed ? "Proposta di GAIA dal nome: da confermare" : undefined} className={`inline-flex overflow-hidden rounded-lg border border-slate-300 text-xs ${proposed ? "italic" : ""}`}>
    {CATEGORIES.map(([option, label]) => <button key={label} type="button" aria-pressed={value === option} disabled={!enabled} onClick={() => onPick(option)} className={`px-2 py-1 ${value === option ? "bg-[#1d4e35] text-white" : "bg-white text-slate-700"}`}>{label}</button>)}
  </span>;
}
