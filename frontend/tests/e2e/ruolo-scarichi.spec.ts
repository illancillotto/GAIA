import { expect, test, type Page, type Request } from "@playwright/test";
import type {
  ImportPreview, ImportSummary, Matrix, MatrixCell, RunPayer, RunSummary, ScarichiArea, ScarichiNotice, ScarichiRun, ScarichiYear, ScarichiYearDetail,
} from "../../src/types/ruolo-scarichi";

/**
 * Real frontend, synthetic API. Shapes, decimal formats, statuses and conflict messages follow
 * backend/app/modules/ruolo/scarichi (years, imports, runs, notices) and its routes.
 */
const TOKEN = "scarichi-synthetic-session";
const CREATED_AT = "2026-12-07 10:00:00+00:00";
const FILE = "riparto-finto.xlsx";
const TOWN = { tax_code: "80000000011", name: "Comune Finto", surface: "10000", weighted: "15000" };
const ROADS = { tax_code: "00000000022", name: "Ente Strade Finto", surface: "5000", weighted: "5000" };
const PAYERS = [TOWN, ROADS];
// 20.000 weighted units, so each year splits exactly 3 to 1.
const AMOUNTS: Record<number, { total: string; shares: string[] }> = {
  2023: { total: "1234.56", shares: ["925.92", "308.64"] },
  2024: { total: "3000", shares: ["2250", "750"] },
};

type YearState = {
  amount: string | null; source: string | null; act: string | null; verified: boolean;
  imported: "staged" | "confirmed" | null; run: "calculated" | "approved" | null;
  requested?: { tax_code: string; amount: string; reference: string };
};
type Notice = ScarichiNotice & { template_version: string };
type Server = { years: Record<number, YearState>; notices: Notice[]; commands: { call: string; body: unknown }[]; rejected: string[] };
type Reply = { status: number; json: unknown };

const EMPTY: YearState = { amount: null, source: null, act: null, verified: false, imported: null, run: null };
const READY: YearState = { amount: "1234.56", source: "Excel finto", act: "Atto finto 1", verified: true, imported: "confirmed", run: "approved" };

/** Checks the fields the page relies on and allows the extra ones sent by the backend. */
const shape = <T>(value: T & Record<string, unknown>): T => value;
const ok = (json: unknown): Reply => ({ status: 200, json });
const conflict = (detail: string): Reply => ({ status: 409, json: { detail } });
const uuid = (kind: number, value: number) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(value).padStart(12, "0")}`;
const runId = (year: number) => uuid(1, year);
const importId = (year: number) => uuid(2, year);
const share = (year: number, code: string) => AMOUNTS[year].shares[PAYERS.findIndex((payer) => payer.tax_code === code)];
const cents = (value: string) => Math.round(Number(value) * 100);

function runSummary(year: number, state: YearState): RunSummary[] {
  return state.run ? [{ id: runId(year), version: 1, status: state.run, amount: AMOUNTS[year].total, allocated: AMOUNTS[year].total }] : [];
}

function yearSummary(year: number, state: YearState): ScarichiYear {
  const loaded = state.imported === "confirmed";
  return {
    year, closed: false, amount: state.amount, amount_source: state.source, act_reference: state.act, notice_text: null, payment_text: null,
    notices_cleared: false, clearance_note: null, areas: loaded ? 2 : 0, unverified: loaded && !state.verified ? 5 : 0, surface: loaded ? "15000.0000" : "0",
    payers: loaded ? 2 : 0, held: 0, runs: runSummary(year, state), approved_run_id: state.run === "approved" ? runId(year) : null,
  };
}

function importSummary(year: number, status: string): ImportSummary {
  return { id: importId(year), filename: FILE, sha256: "a".repeat(64), status, created_at: CREATED_AT };
}

function yearDetail(year: number, state: YearState): ScarichiYearDetail {
  const loaded = state.imported === "confirmed";
  const index = { source: `${FILE} (aaaaaaaaaaaa)`, verified: state.verified };
  return {
    ...yearSummary(year, state),
    indexes: loaded ? [{ kind: "basin", code: "b01", value: "1", ...index }, { kind: "category", code: "Strada", value: "1", ...index }, { kind: "category", code: "Urbano", value: "1.5", ...index }] : [],
    payer_rows: loaded ? PAYERS.map(({ tax_code, name }) => ({
      tax_code, name, subject_id: null, pec: "ente@example.test", address: "Via Inventata 1", city: "Finto", cap: "00000", hold_reason: null,
      requested_amount: state.requested?.tax_code === tax_code ? state.requested.amount : null,
      requested_reference: state.requested?.tax_code === tax_code ? state.requested.reference : null,
    })) : [],
    imports: state.imported ? [importSummary(year, state.imported)] : [],
  };
}

function preview(year: number, status: string): ImportPreview {
  return shape<ImportPreview>({
    ...importSummary(year, status), year, sheet: "riparto", areas: 2, payers: 2, surface: "15000", suggested_amount: AMOUNTS[year].total,
    indexes: { category: { Urbano: "1.5", Strada: "1" }, basin: { b01: "1" } }, sample: [],
    anomalies: [{ severity: "warning", code: "duplicate_rows", message: "Righe identiche: [7, 8]", row: 7 }, { severity: "info", code: "missing_channel", message: "2 superfici senza scarico indicato", row: null }],
  });
}

function areas(state: YearState): { items: ScarichiArea[]; total: number } {
  const items = state.imported !== "confirmed" ? [] : PAYERS.map((payer, index) => shape<ScarichiArea>({
    id: uuid(3, index), tax_code: payer.tax_code, category: index ? "Strada" : "Urbano", basin: "b01", name: `Superficie inventata ${index + 1}`, surface: payer.surface,
    municipality: "FINTO", references: {}, provenance: "DOCUMENT_IMPORT", source_year: null, source_row: index + 2, verified: state.verified, excluded_reason: null,
  }));
  return { items, total: items.length };
}

function runDetail(year: number, state: YearState): ScarichiRun {
  const total = AMOUNTS[year].total;
  const payers: RunPayer[] = PAYERS.map((payer) => ({ ...payer, amount: share(year, payer.tax_code) }));
  return shape<ScarichiRun>({
    ...runSummary(year, state)[0], year, residual: "0.00", coefficient: (Number(total) / 20000).toFixed(16), rules_version: "proporzionale-1", payers,
    anomalies: [{ code: "contribuenti_non_collegati_alle_Utenze", message: "2 contribuenti non collegati alle Utenze" }],
    reconciliation: { expected_total: total, compared: 2, differences: [] }, input_hash: "b".repeat(64), weighted_total: "20000", note: null, created_at: CREATED_AT, inputs: {},
  });
}

const activeNotice = (server: Server, year: number, code: string) => server.notices.find((notice) => notice.status !== "cancelled" && notice.tax_code === code && notice.positions.some((position) => position.year === year));

function matrix(server: Server): Matrix {
  const loaded = Object.entries(server.years).filter(([, state]) => state.imported === "confirmed");
  const items = PAYERS.map(({ tax_code, name }) => {
    const cells = loaded.map(([key, state]): [string, MatrixCell] => {
      const year = Number(key);
      const notice = activeNotice(server, year, tax_code);
      const requested = state.requested?.tax_code === tax_code ? state.requested : null;
      return [key, {
        amount: state.run === "approved" ? Number(share(year, tax_code)).toFixed(2) : null, hold_reason: null,
        requested_amount: requested?.amount ?? null, requested_reference: requested?.reference ?? null,
        notice: notice ? { id: notice.id, status: notice.status, outdated: false } : null,
      }];
    });
    const total = cells.reduce((sum, [, cell]) => sum + cents(cell.amount ?? "0"), 0);
    return { tax_code, name, subject_id: null, total: (total / 100).toFixed(2), years: Object.fromEntries(cells) };
  });
  return { years: Object.keys(server.years).map(Number), items: loaded.length ? items : [] };
}

function addNotice(server: Server, code: string, years: number[], layout: string, status = "draft"): Notice {
  const notice = shape<Notice>({
    id: uuid(4, server.notices.length), tax_code: code, name: PAYERS.find((payer) => payer.tax_code === code)!.name, status, sha256: "c".repeat(64), protocol_reference: null, cancel_reason: null,
    total: String(years.reduce((sum, year) => sum + cents(share(year, code)), 0) / 100), template_version: `test-${layout}`, created_at: CREATED_AT,
    positions: years.map((year) => ({ year, amount: share(year, code), run_id: runId(year) })),
  });
  server.notices.unshift(notice);
  return notice;
}

function createNotices(server: Server, body: { tax_code: string; years: number[]; layout: string }): Reply {
  const years = [...body.years].sort();
  for (const year of years) {
    const state = server.years[year];
    if (state.requested?.tax_code === body.tax_code) return conflict(`${year}: importo già richiesto (${state.requested.reference})`);
    if (state.run !== "approved") return conflict(`${year}: nessun riparto approvato per ${body.tax_code}`);
    if (activeNotice(server, year, body.tax_code)) return conflict("Esiste già un avviso attivo per una delle annualità selezionate");
  }
  const groups = body.layout === "separate" ? years.map((year) => [year]) : [years];
  return ok({ items: groups.map((group) => ({ ...addNotice(server, body.tax_code, group, body.layout), existing: false })) });
}

function approve(year: number, state: YearState): Reply {
  if (state.run !== "calculated") return conflict("Solo un riparto calcolato può essere approvato");
  if (!state.act || !state.source) return conflict("Indicare fonte dell'importo e atto di riferimento prima di approvare");
  if (!state.verified) return conflict("Superfici o indici ancora da verificare");
  state.run = "approved";
  return ok(runDetail(year, state));
}

function calculate(server: Server, years: number[]): Reply {
  return ok({ items: years.map((year) => {
    const state = server.years[year];
    if (!state.amount) return { year, run: null, error: `Annualità ${year}: Importo da ripartire mancante o non positivo` };
    state.run = "calculated";
    return { year, run: runDetail(year, state), error: null };
  }) });
}

function command(server: Server, call: string, body: never): Reply | null {
  const year = Number(/\/years\/(\d{4})/.exec(call)?.[1] ?? /(\d{4})(?:\/\w+)?$/.exec(call)?.[1]);
  const state = server.years[year];
  switch (call.replace(/\/years\/\d{4}/, "/years/:year").replace(/\/[\da-f-]{36}/, "/:id")) {
    case "POST /years": {
      const created = (body as { year: number }).year;
      server.years[created] = { ...EMPTY };
      return ok(yearSummary(created, server.years[created]));
    }
    case "POST /years/:year/imports":
      state.imported = "staged";
      return ok(preview(year, "staged"));
    case "POST /imports/:id/confirm":
      Object.assign(state, { imported: "confirmed", amount: AMOUNTS[year].total, source: `${FILE} (aaaaaaaaaaaa)` });
      return ok(preview(year, "confirmed"));
    case "PATCH /years/:year": {
      const values = body as { amount: string; amount_source: string; act_reference: string };
      Object.assign(state, { amount: values.amount, source: values.amount_source, act: values.act_reference });
      return ok(yearSummary(year, state));
    }
    case "POST /years/:year/verify":
      state.verified = true;
      return ok(yearSummary(year, state));
    case "POST /runs": return calculate(server, (body as { years: number[] }).years);
    case "POST /runs/:id/approve": return approve(year, state);
    case "POST /notices": return createNotices(server, body);
    default: return null;
  }
}

function read(server: Server, path: string): unknown {
  const year = Number(/(\d{4})(?:\/(?:areas|audit))?$/.exec(path)?.[1]);
  const state = server.years[year];
  if (path === "/years") return { items: Object.entries(server.years).map(([key, value]) => yearSummary(Number(key), value)).reverse() };
  if (path === "/matrix") return matrix(server);
  if (path === "/notices") return { items: server.notices };
  if (/^\/years\/\d{4}$/.test(path)) return yearDetail(year, state);
  if (path.endsWith("/areas")) return areas(state);
  if (path.endsWith("/audit")) return { items: [{ id: 1, action: "create", entity: "year", before: null, after: null, reason: null, actor_id: 1, created_at: CREATED_AT }], total: 1 };
  if (path.startsWith("/runs/")) return runDetail(year, state);
  if (path.startsWith("/imports/")) return preview(year, state.imported!);
  // Lists added later to the page start empty instead of breaking these scenarios.
  return { items: [] };
}

function payload(request: Request): never {
  const upload = request.headers()["content-type"]?.startsWith("multipart/form-data");
  return (upload ? /filename="([^"]+)"/.exec(request.postDataBuffer()!.toString("latin1"))?.[1] : request.postDataJSON()) as never;
}

async function open(page: Page, keys: string[], years: Record<number, YearState>) {
  const server: Server = { years, notices: [], commands: [], rejected: [] };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });
  await page.addInitScript((token) => localStorage.setItem("gaia.access_token", token), TOKEN);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api/, "");
    if (path === "/auth/me") return route.fulfill({ json: { id: 1, username: "synthetic", role: "operator", is_active: true, enabled_modules: ["ruolo"] } });
    if (path === "/auth/my-permissions") return route.fulfill({ json: { sections: [], granted_keys: keys.map((key) => `ruolo.scarichi.${key}`) } });
    if (!path.startsWith("/ruolo/scarichi/")) return route.fulfill({ json: {} });
    const local = path.replace("/ruolo/scarichi", "");
    const call = `${request.method()} ${local}`;
    if (request.headers().authorization !== `Bearer ${TOKEN}`) server.rejected.push(`${call} senza token`);
    if (request.method() === "GET") return route.fulfill({ json: read(server, local) });
    const body = payload(request);
    server.commands.push({ call, body });
    const reply = command(server, call, body);
    if (!reply) server.rejected.push(call);
    return route.fulfill(reply ?? { status: 404, json: { detail: "Not Found" } });
  });
  await page.goto("/ruolo/scarichi");
  await expect(page.getByRole("region", { name: "Annualità", exact: true })).toBeVisible();
  return { server, errors };
}

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

async function confirmWithReason(page: Page, label: string, reason: string) {
  await page.getByRole("button", { name: label, exact: true }).click();
  const confirm = page.getByRole("button", { name: `Conferma ${label.toLowerCase()}`, exact: true });
  await expect(confirm).toBeDisabled();
  await page.getByRole("textbox", { name: `Motivazione: ${label}` }).fill(reason);
  await expectNoPageOverflow(page);
  await confirm.click();
}

/** The shell clips horizontal overflow, so the document width alone would hide cut content. */
async function expectNoPageOverflow(page: Page) {
  const wide = await page.getByRole("tablist", { name: "Sezioni scarichi" }).evaluate((start) => {
    const found: string[] = [];
    for (let node = start.parentElement; node; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth) found.push(`${node.tagName}.${node.className}: ${node.scrollWidth} > ${node.clientWidth}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth) found.push("document");
    return found;
  });
  expect(wide).toEqual([]);
}

for (const width of [1440, 390]) {
  test(`dall'anno alla bozza di avviso a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { server, errors } = await open(page, ["view", "manage", "approve"], { 2023: { ...READY } });
    const years = region(page, "Annualità");

    await years.getByRole("textbox", { name: "Nuovo anno" }).fill("2024");
    await years.getByRole("button", { name: "Crea annualità" }).click();
    const row = years.getByRole("row").filter({ has: page.getByRole("button", { name: "2024", exact: true }) });
    await expect(row).toContainText("Non calcolato");
    await row.getByRole("button", { name: "2024", exact: true }).click();

    await tab(page, "Importazione").click();
    const importing = region(page, "Importazione Excel 2024");
    await importing.getByLabel("File del riparto (.xlsx)").setInputFiles({ name: FILE, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("contenuto inventato") });
    await expect(importing.getByText("Foglio «riparto»: 2 superfici, 2 contribuenti, 15.000 mq. Importo nel file: 3.000,00 €. Stato: In anteprima.")).toBeVisible();
    await expect(importing.getByRole("row", { name: "Da controllare 7 Righe identiche: [7, 8]" })).toBeVisible();
    await expect(row).toContainText("0 mq");
    expect(server.years[2024].imported).toBe("staged");
    await expectNoPageOverflow(page);
    await importing.getByRole("button", { name: "Conferma importazione" }).click();
    await expect(importing.getByRole("listitem").filter({ hasText: FILE })).toContainText("Confermata");
    await expect(importing.getByRole("button", { name: "Conferma importazione" })).toHaveCount(0);
    await expect(row).toContainText("15.000 mq");

    await tab(page, "Dati e atti").click();
    const data = region(page, "Dati e atti 2024");
    await expect(data.getByRole("textbox", { name: /^Importo da ripartire/ })).toHaveValue("3000");
    await data.getByRole("textbox", { name: "Atto di riferimento" }).fill("Atto finto 2");
    await data.getByRole("textbox", { name: "Motivo della modifica" }).fill("Atto inventato per la prova");
    await data.getByRole("button", { name: "Salva dati annualità" }).click();
    await expect.poll(() => server.years[2024].act).toBe("Atto finto 2");
    await confirmWithReason(page, "Segna dati verificati", "Dati inventati controllati");
    await expect(data.getByRole("button", { name: "Segna dati verificati" })).toBeDisabled();

    await years.getByRole("checkbox", { name: "Seleziona 2024" }).check();
    await years.getByRole("button", { name: "Calcola le annualità selezionate" }).click();
    await expect(years.getByRole("list", { name: "Esito dei calcoli" })).toHaveText("2024: calcolata la versione 1");
    await expect(row).toContainText("Da approvare");

    await tab(page, "Riparti").click();
    const runs = region(page, "Riparti 2024");
    await runs.getByRole("button", { name: "Versione 1", exact: true }).click();
    await expect(runs.getByText("Ripartiti 3.000,00 € su 3.000,00 €.")).toBeVisible();
    await expect(runs.getByText("Confronto con l'Excel: 2 contribuenti, 0 differenze")).toBeVisible();
    await expect(runs.getByRole("row").filter({ hasText: TOWN.name })).toContainText("2.250,00 €");
    await confirmWithReason(page, "Approva riparto", "Riparto inventato controllato");
    await expect(runs.getByRole("listitem").filter({ hasText: "Versione 1" })).toContainText("Approvato");
    await expect(runs.getByRole("button", { name: "Approva riparto" })).toHaveCount(0);
    await expect(row).toContainText("Approvato");
    await expectNoPageOverflow(page);

    await tab(page, "Posizioni pluriennali").click();
    const positions = region(page, "Posizioni pluriennali");
    const town = positions.getByRole("row").filter({ hasText: TOWN.name });
    await expect(town).toContainText("925,92 €");
    await expect(town).toContainText("2.250,00 €");
    await expect(town).toContainText("3.175,92 €");
    await expect(positions.getByRole("button", { name: /^Prepara bozze/ })).toBeDisabled();
    await positions.getByRole("checkbox", { name: `Seleziona ${TOWN.name}` }).check();
    await positions.getByRole("checkbox", { name: "Anno 2023" }).check();
    await positions.getByRole("checkbox", { name: "Anno 2024" }).check();
    await positions.getByRole("combobox", { name: "Formato avvisi" }).selectOption({ label: "Avviso cumulativo" });
    await expectNoPageOverflow(page);
    await positions.getByRole("button", { name: "Prepara bozze per 1 contribuenti" }).click();
    await expect(positions.getByText("1 pronti, 0 non preparati.")).toBeVisible();
    await expect(town.getByText("Bozza", { exact: true })).toHaveCount(2);

    await tab(page, "Avvisi").click();
    const notice = region(page, "Avvisi").getByRole("row").filter({ hasText: TOWN.tax_code });
    await expect(notice).toHaveCount(1);
    await expect(notice.getByRole("cell", { name: "2023, 2024", exact: true })).toBeVisible();
    await expect(notice.getByRole("cell", { name: "3.175,92 €", exact: true })).toBeVisible();
    await expect(notice.getByRole("cell", { name: "Bozza", exact: true })).toBeVisible();
    await expectNoPageOverflow(page);

    expect(server.commands).toEqual([
      { call: "POST /years", body: { year: 2024 } },
      { call: "POST /years/2024/imports", body: FILE },
      { call: `POST /imports/${importId(2024)}/confirm`, body: {} },
      { call: "PATCH /years/2024", body: { amount: "3000", amount_source: `${FILE} (aaaaaaaaaaaa)`, act_reference: "Atto finto 2", reason: "Atto inventato per la prova", notice_text: null, payment_text: null } },
      { call: "POST /years/2024/verify", body: { reason: "Dati inventati controllati" } },
      { call: "POST /runs", body: { years: [2024] } },
      { call: `POST /runs/${runId(2024)}/approve`, body: { reason: "Riparto inventato controllato" } },
      { call: "POST /notices", body: { tax_code: TOWN.tax_code, years: [2023, 2024], layout: "cumulative" } },
    ]);
    expect(server.rejected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

const COMMANDS = /^(Salva|Crea|Calcola|Copia|Conferma|Approva|Annulla|Autorizza|Revoca|Segna|Chiudi|Riapri|Modifica|Nuov|Simula|Prepara|Rendi|Registra)/;
const READ_ONLY_VIEWS = ["Storico"];

/** Opens every section at 390px, with data in the states that offer the most commands. */
async function commandsByView(page: Page, keys: string[]) {
  await page.setViewportSize({ width: 390, height: 844 });
  const { server, errors } = await open(page, keys, { 2023: { ...READY }, 2024: { ...READY, amount: "3000", verified: false, run: "calculated" } });
  addNotice(server, TOWN.tax_code, [2023], "separate");
  addNotice(server, ROADS.tax_code, [2023], "separate", "final");
  const found: Record<string, number> = {};
  const workspace = page.locator(".ruolo-module-content");
  const visit = async (name: string) => {
    found[name] = await workspace.getByRole("button", { name: COMMANDS }).count() + await workspace.getByLabel("File del riparto (.xlsx)").count();
    await expectNoPageOverflow(page);
  };
  await visit("Annualità");
  await region(page, "Annualità").getByRole("button", { name: "2024", exact: true }).click();
  for (const name of ["Dati e atti", "Importazione", "Superfici", "Contribuenti", "Bacini e indici", "Riparti", "Storico"]) {
    await tab(page, name).click();
    const panel = region(page, name === "Importazione" ? "Importazione Excel 2024" : `${name} 2024`);
    await expect(panel).toBeVisible();
    if (name === "Importazione") {
      await panel.getByRole("button", { name: FILE }).click();
      await expect(panel.getByText("Stato: Confermata.")).toBeVisible();
    }
    if (name === "Riparti") {
      await panel.getByRole("button", { name: "Versione 1", exact: true }).click();
      await expect(panel.getByText("Ripartiti 3.000,00 €")).toBeVisible();
    }
    if (name === "Superfici" || name === "Storico") await expect(panel.getByRole("row").nth(1)).toBeVisible();
    // Only this panel: the year list above it is counted on its own.
    found[name] = await panel.getByRole("button", { name: COMMANDS }).count() + await panel.getByLabel("File del riparto (.xlsx)").count();
    await expectNoPageOverflow(page);
  }
  for (const name of ["Posizioni pluriennali", "Avvisi"]) {
    await tab(page, name).click();
    await expect(region(page, name).getByRole("row").filter({ hasText: TOWN.name })).toBeVisible();
    await visit(name);
  }
  expect(server.commands).toEqual([]);
  expect(server.rejected).toEqual([]);
  expect(errors).toEqual([]);
  return found;
}

test("la sola consultazione non offre comandi di modifica o approvazione", async ({ page }) => {
  const found = await commandsByView(page, ["view"]);
  expect(Object.keys(found)).toHaveLength(10);
  expect(Object.entries(found).filter(([, count]) => count > 0)).toEqual([]);
  await expect(page.getByRole("button", { name: "PDF", exact: true })).toHaveCount(2);
});

test("con tutti i permessi ogni sezione modificabile offre comandi ed entra in 390px", async ({ page }) => {
  const found = await commandsByView(page, ["view", "manage", "approve"]);
  expect(Object.entries(found).filter(([, count]) => count === 0).map(([name]) => name)).toEqual(READ_ONLY_VIEWS);
});

test("un importo già richiesto viene spiegato senza perdere la selezione", async ({ page }) => {
  const requested = { tax_code: TOWN.tax_code, amount: "925.92", reference: "Nota finta 12/2023" };
  const { server } = await open(page, ["view", "manage"], { 2023: { ...READY, requested }, 2024: { ...READY, amount: "3000" } });
  await tab(page, "Posizioni pluriennali").click();
  const positions = region(page, "Posizioni pluriennali");
  const check = (name: string) => positions.getByRole("checkbox", { name, exact: true });
  const chosen = [`Seleziona ${TOWN.name}`, `Seleziona ${ROADS.name}`, "Anno 2023", "Anno 2024"];
  for (const name of chosen) await check(name).check();
  const layout = positions.getByRole("combobox", { name: "Formato avvisi" });
  await layout.selectOption({ label: "Avviso cumulativo" });
  await positions.getByRole("button", { name: "Prepara bozze per 2 contribuenti" }).click();

  const failures = positions.getByRole("list", { name: "Avvisi non preparati" });
  await expect(positions.getByText("1 pronti, 1 non preparati.")).toBeVisible();
  // The refreshed matrix shows the draft of the other payer: the selection survives the reload too.
  await expect(positions.getByRole("row").filter({ hasText: ROADS.name }).getByText("Bozza", { exact: true })).toHaveCount(2);
  await expect(failures.getByRole("listitem")).toHaveText([`${TOWN.tax_code}: 2023: importo già richiesto (Nota finta 12/2023)`]);
  for (const name of chosen) await expect(check(name)).toBeChecked();
  await expect(layout).toHaveValue("cumulative");

  // Same selection, without what was already handled: the remaining year goes through.
  await check("Anno 2023").uncheck();
  await check(`Seleziona ${ROADS.name}`).uncheck();
  await positions.getByRole("button", { name: "Prepara bozze per 1 contribuenti" }).click();
  await expect(positions.getByText("1 pronti, 0 non preparati.")).toBeVisible();
  await expect(failures.getByRole("listitem")).toHaveCount(0);
  expect(server.commands.map(({ body }) => body)).toEqual([
    { tax_code: TOWN.tax_code, years: [2023, 2024], layout: "cumulative" },
    { tax_code: ROADS.tax_code, years: [2023, 2024], layout: "cumulative" },
    { tax_code: TOWN.tax_code, years: [2024], layout: "cumulative" },
  ]);
  expect(server.rejected).toEqual([]);
});

test("a 390px gli anni restano selezionabili con quattro annualità", async ({ page }) => {
  // Known defect: globals.css hides the header of Ruolo tables with 7 or more columns on small
  // screens, and the year checkboxes live there. Remove this line together with the fix.
  test.fail();
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, ["view", "manage"], { 2021: { ...EMPTY }, 2022: { ...EMPTY }, 2023: { ...READY }, 2024: { ...READY, amount: "3000" } });
  await tab(page, "Posizioni pluriennali").click();
  const positions = region(page, "Posizioni pluriennali");
  await expect(positions.getByRole("checkbox", { name: `Seleziona ${TOWN.name}` })).toBeVisible();
  await expect(positions.getByRole("checkbox", { name: "Anno 2024" })).toBeVisible({ timeout: 3_000 });
});
