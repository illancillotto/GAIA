import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NoticeWizard } from "@/components/ruolo/scarichi/wizard";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), readScarichiPdf: vi.fn(), previewScarichiBody: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);

const RUN = { id: "r1", version: 2, status: "approved", amount: "100", allocated: "100" };
const BASE = {
  closed: false, amount: "100", amount_source: null, act_reference: null, notice_text: "Testo Comuni", notice_text_ente: "Testo enti", notice_text_privato: "Testo privati",
  payment_text: "Pagamento", notices_cleared: true, clearance_note: null, areas: 1, unverified: 0, surface: "10", payers: 3, held: 0, runs: [RUN], approved_run_id: "r1",
  scope: "all" as const, unclassified: 0,
};
const YEARS = [
  { ...BASE, year: 2024 },
  { ...BASE, year: 2023, notices_cleared: false },
  { ...BASE, year: 2025, runs: [], approved_run_id: null },
];
const NOTICE = { id: "n1", notice_number: null as string | null, register_document_id: null, tax_code: "RSSMRA80A01G113X", name: "Rossi (prova)", total: "50", status: "draft", sha256: "x", protocol_reference: null, cancel_reason: null, positions: [{ year: 2023, amount: "20" }, { year: 2024, amount: "30" }] };
const PLAN_ITEM = { tax_code: "00000000011", name: "Comune (prova)", category: "comune", years: [2024], total: "30", reason: null };
const ACCESS = { token: "t", canManage: true, canApprove: true };

let notices: unknown[];
let plan: unknown;

const MESSAGE = { subject: "Avviso {numero_avviso}", body: "Spett.le {nome}", saved: false };

beforeEach(() => {
  notices = [NOTICE, { ...NOTICE, id: "n2", status: "final", notice_number: "2024000001" }, { ...NOTICE, id: "n3", status: "cancelled" }, { ...NOTICE, id: "n4", positions: [{ year: 2020, amount: "1" }] }];
  plan = { years: [2023, 2024], layout: "cumulative", items: [{ ...PLAN_ITEM, state: "existing" }], skipped: [] };
  api.readScarichi.mockImplementation(async (_token: string, path: string) => (path === "/pec/message" ? MESSAGE : path === "/dispatch" ? { message_saved: true, items: [] } : { items: notices }));
  api.sendScarichi.mockImplementation(async (_token: string, _method: string, path: string) => (path === "/notices/plan" ? plan : {}));
  api.readScarichiPdf.mockResolvedValue(new Blob(["%PDF"]));
  URL.createObjectURL = vi.fn(() => "blob:avviso");
  URL.revokeObjectURL = vi.fn();
  api.previewScarichiBody.mockResolvedValue(undefined);
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

/** Opens the wizard and goes to the first step, wherever it started from. */
async function show(access = ACCESS, years: typeof YEARS = YEARS) {
  const onChange = vi.fn();
  render(<NoticeWizard access={access} years={years} revision={0} onChange={onChange} />);
  fireEvent.click(await screen.findByRole("button", { name: /1\. Anni|Prepara altri avvisi/ }));
  return onChange;
}

const step = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Through the texts, up to the drafts. */
async function toConfirm() {
  step(/Avanti: il testo/);
  step(/Avanti: controlla/);
  await screen.findAllByRole("button", { name: "Anteprima" });
}

describe("Prepara gli avvisi", () => {
  it.each([
    ["the drafts still to confirm", () => notices, "Controlla e conferma"],
    ["the sending when every notice is confirmed", () => [notices[1], notices[2]], "L'invio degli avvisi"],
    ["the years when there are no notices", () => [], "Quali anni chiedere"],
  ])("opens on %s", async (_case, items, heading) => {
    notices = items();
    const view = render(<NoticeWizard access={ACCESS} years={YEARS} revision={0} onChange={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Carico gli avvisi");
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    // Chosen once: a later refresh does not move the operator.
    if (heading === "L'invio degli avvisi") step(/Prepara altri avvisi/); else step(/1\. Anni/);
    await act(async () => view.rerender(<NoticeWizard access={ACCESS} years={YEARS} revision={1} onChange={vi.fn()} />));
    expect(screen.getByRole("heading", { name: "Quali anni chiedere" })).toBeInTheDocument();
  });

  it("says when the notices cannot be read and starts from the years", async () => {
    api.readScarichi.mockRejectedValue(new Error("Elenco non disponibile"));
    render(<NoticeWizard access={ACCESS} years={YEARS} revision={0} onChange={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Elenco non disponibile");
    expect(screen.getByRole("heading", { name: "Quali anni chiedere" })).toBeInTheDocument();
  });

  it("chooses only the years with an approved riparto", async () => {
    notices = [];
    await show();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([true, true, false]);
    expect(boxes[2]).toBeDisabled();
    expect(screen.getByText(/Riparto non approvato/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2\. Testo/ })).toBeDisabled();
    fireEvent.click(boxes[0]); fireEvent.click(boxes[1]);
    expect(screen.getByRole("button", { name: "Avanti: il testo" })).toBeDisabled();
    fireEvent.click(boxes[1]); fireEvent.click(boxes[0]);
    step(/Avanti: il testo/);
    expect(screen.getByLabelText("Testo: Comuni")).toHaveValue("Testo Comuni");
    step(/1\. Anni/);
    expect(screen.getByRole("button", { name: /1\. Anni/ })).toHaveAttribute("aria-current", "step");
  });

  it("edits, previews and saves the texts of every kind of recipient", async () => {
    const onChange = await show();
    step(/Avanti: il testo/);
    fireEvent.click(screen.getByRole("tab", { name: "Privati" }));
    fireEvent.change(screen.getByLabelText("Testo: Privati"), { target: { value: "Nuovo privati" } });
    expect(screen.getByRole("status")).toHaveTextContent("salvalo");
    expect(screen.getByRole("button", { name: "Avanti: controlla e conferma" })).toBeDisabled();
    step(/Vedi l'anteprima/);
    await waitFor(() => expect(api.previewScarichiBody).toHaveBeenCalledWith("t", "/wizard/preview", { years: [2023, 2024], category: "privato", notice_text: "Nuovo privati", payment_text: "Pagamento" }));
    fireEvent.click(screen.getByRole("tab", { name: "Pagamento (per tutti)" }));
    fireEvent.change(screen.getByLabelText("Testo: Pagamento (per tutti)"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Salva il testo" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Testo: Pagamento (per tutti)"), { target: { value: "Paga {totale}" } });
    api.sendScarichi.mockRejectedValueOnce(new Error("Segnaposto sconosciuto"));
    step(/Salva il testo/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Segnaposto sconosciuto");
    step(/Salva il testo/);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(api.sendScarichi).toHaveBeenLastCalledWith("t", "POST", "/wizard/texts", { years: [2023, 2024], notice_text: "Testo Comuni", notice_text_ente: "Testo enti", notice_text_privato: "Nuovo privati", payment_text: "Paga {totale}" });
    step(/Indietro/);
    expect(screen.getByRole("button", { name: "Avanti: il testo" })).toBeInTheDocument();
  });

  it("needs the approval permission to save the texts and confirm", async () => {
    await show({ ...ACCESS, canApprove: false });
    step(/Avanti: il testo/);
    expect(screen.getByText(/Per salvare il testo/)).toBeInTheDocument();
    step(/Indietro/);
    await toConfirm();
    expect(await screen.findByText(/Per confermare/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Conferma 1 avvisi/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Annulla e rifai la bozza" })).not.toBeInTheDocument();
  });

  it("creates the missing drafts and opens them", async () => {
    plan = { years: [2023, 2024], layout: "cumulative", items: [{ ...PLAN_ITEM, state: "new" }, { ...PLAN_ITEM, tax_code: "2", name: "Altro (prova)", state: "new" }], skipped: [] };
    const onChange = await show();
    step(/Avanti: il testo/);
    step(/Avanti: controlla/);
    const confirm = await screen.findByRole("button", { name: "Crea 2 bozze" });
    expect(screen.getByText(/Mancano ancora 2 bozze/)).toBeInTheDocument();
    api.sendScarichi.mockRejectedValueOnce(new Error("Avviso già attivo"));
    fireEvent.click(confirm);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(screen.getByRole("status")).toHaveTextContent("Bozze create 2 di 2");
    expect(screen.getByText("Comune (prova): Avviso già attivo")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Anteprima" })[0]);
    expect(await screen.findByTitle("Avviso Rossi (prova)")).toBeInTheDocument();
    expect(api.readScarichiPdf).toHaveBeenCalledWith("t", "/notices/n1/pdf");
  });

  it("shows one alphabetical list when every draft is ready", async () => {
    const check = { code: "attachments", level: "medium", label: "Allegati mancanti", message: "Manca la planimetria" };
    const review = { category: "privato", subject_id: null, pec: null, utenze_pec: null, utenze_email: null, address: null, checks: [check] };
    notices = [NOTICE, { ...NOTICE, id: "n5", tax_code: "5", name: "Bianchi (prova)", review }];
    await show();
    step(/Avanti: il testo/);
    step(/Avanti: controlla/);
    expect(await screen.findByText("Bozze pronte: 2. Non ne manca nessuna.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Crea/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(1);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Bianchi (prova)");
    expect(rows[0]).toHaveTextContent("Allegati mancanti");
    expect(rows[1]).toHaveTextContent("Rossi (prova)");
    fireEvent.click(screen.getByRole("button", { name: "Allegati mancanti (1)" }));
    expect(screen.queryByText("Rossi (prova)")).not.toBeInTheDocument();
  });

  it("says when there is nothing to prepare", async () => {
    notices = [];
    await show();
    step(/Avanti: il testo/);
    step(/Avanti: controlla/);
    expect(await screen.findByText("Non ci sono bozze da creare.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vai all'invio" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^Conferma/ })).not.toBeInTheDocument();
  });

  it("lists only what is still to create or blocked", async () => {
    plan = { years: [2023, 2024], layout: "cumulative", skipped: [{ tax_code: "9", name: "Sospeso (prova)", reason: "2024: posizione sospesa" }], items: [
      { ...PLAN_ITEM, state: "existing" }, { ...PLAN_ITEM, tax_code: "3", category: null, state: "conflict", reason: "Esiste già un avviso attivo" }, { ...PLAN_ITEM, tax_code: "4", state: "new" },
    ] };
    await show();
    step(/Avanti: il testo/);
    step(/Avanti: controlla/);
    const preview = await screen.findByRole("region", { name: "Bozze da creare" });
    for (const text of ["Per le annualità 2023, 2024 le bozze da creare sono 1", "Avviso diverso già attivo", "Esiste già un avviso attivo", "Da classificare", "Sospeso (prova): 2024: posizione sospesa"]) expect(preview).toHaveTextContent(text);
    expect(preview).not.toHaveTextContent("00000000011");
  });

  it("reports a plan that cannot be prepared", async () => {
    notices = [];
    api.sendScarichi.mockRejectedValueOnce(new Error("Annualità chiusa"));
    await show();
    step(/Avanti: il testo/);
    step(/Avanti: controlla/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Annualità chiusa");
    step(/Indietro/);
    expect(screen.getByLabelText("Testo: Comuni")).toBeInTheDocument();
  });

  it("authorizes the years, confirms the drafts and redoes a confirmed notice", async () => {
    const onChange = await show();
    await toConfirm();
    const confirm = await screen.findByRole("button", { name: "Conferma 1 avvisi" });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    api.sendScarichi.mockImplementation(async (_token: string, _method: string, path: string) => {
      if (path.endsWith("/finalize")) throw new Error("Testo mancante");
      return path === "/notices/plan" ? plan : {};
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "PUT", "/years/2023/clearance", expect.objectContaining({ cleared: true }));
    expect(screen.getByText("Rossi (prova): Testo mancante")).toBeInTheDocument();
    expect(screen.getByText("Avvisi confermati (1)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annulla e rifai la bozza" }));
    fireEvent.change(screen.getByLabelText("Perché si annulla: Annulla e rifai la bozza"), { target: { value: "importo errato" } });
    fireEvent.click(screen.getByRole("button", { name: "Conferma annulla e rifai la bozza" }));
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices", { tax_code: NOTICE.tax_code, years: [2023, 2024], layout: "cumulative" }));
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/n2/cancel", { reason: "importo errato" });
    step(/Indietro/);
    expect(screen.getByLabelText("Testo: Comuni")).toBeInTheDocument();
  });

  it("asks no authorization when every year is already cleared", async () => {
    notices = [{ ...NOTICE, positions: [{ year: 2024, amount: "30" }] }];
    await show(ACCESS, [YEARS[0]]);
    await toConfirm();
    const confirm = await screen.findByRole("button", { name: "Conferma 1 avvisi" });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Ho controllato le bozze." }));
    await waitFor(() => expect(confirm).toBeEnabled());
  });

  it("confirms nothing the first time until every draft exists", async () => {
    notices = [NOTICE];
    plan = { years: [2023, 2024], layout: "cumulative", items: [{ ...PLAN_ITEM, state: "new" }], skipped: [] };
    await show();
    await toConfirm();
    fireEvent.click(await screen.findByRole("checkbox", { name: /l'ufficio autorizza l'emissione degli avvisi per 2023/ }));
    await screen.findByText(/Mancano ancora 1 bozze/);
    expect(screen.getByRole("button", { name: "Conferma 1 avvisi" })).toBeDisabled();
  });

  it("writes the common PEC message next to the notice texts", async () => {
    await show();
    step(/Avanti: il testo/);
    fireEvent.click(screen.getByRole("tab", { name: "Messaggio PEC" }));
    expect(screen.getByRole("heading", { name: /Il messaggio PEC/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salva il testo" })).not.toBeInTheDocument();
    expect(await screen.findByText(/Testo proposto, non ancora approvato/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "Nuovo oggetto" } });
    fireEvent.change(screen.getByLabelText("Testo della PEC"), { target: { value: "Nuovo testo" } });
    expect(screen.getByText(/Messaggio PEC modificato/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avanti: controlla e conferma" })).toBeDisabled();
    api.sendScarichi.mockRejectedValueOnce(new Error("Segnaposto ammessi"));
    step(/Salva il messaggio PEC/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Segnaposto ammessi");
    api.sendScarichi.mockResolvedValueOnce({ subject: "Nuovo oggetto", body: "Nuovo testo", saved: true });
    step(/Salva il messaggio PEC/);
    await waitFor(() => expect(screen.getByRole("button", { name: "Avanti: controlla e conferma" })).toBeEnabled());
    expect(api.sendScarichi).toHaveBeenLastCalledWith("t", "PUT", "/pec/message", { subject: "Nuovo oggetto", body: "Nuovo testo" });
    expect(screen.queryByText(/non ancora approvato/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva il messaggio PEC" })).toBeDisabled();
  });

  it("reports a common message that cannot be read and ignores late answers", async () => {
    api.readScarichi.mockImplementation(async (_token: string, path: string) => { if (path === "/pec/message") throw new Error("Non leggibile"); return { items: notices }; });
    await show();
    step(/Avanti: il testo/);
    expect(await screen.findByText("Non leggibile")).toBeInTheDocument();
    cleanup();
    for (const settle of [() => Promise.resolve(MESSAGE), () => Promise.reject(new Error("Tardi"))]) {
      let release: () => void = () => {};
      const gate = new Promise<void>((done) => { release = done; });
      api.readScarichi.mockImplementation((_token: string, path: string) => (path === "/pec/message" ? gate.then(settle) : Promise.resolve({ items: [] })));
      await show();
      step(/Avanti: il testo/);
      cleanup();
      await act(async () => { release(); });
    }
  });

  it("ignores a plan that arrives after leaving the page", async () => {
    let release: (value: unknown) => void = () => {};
    api.sendScarichi.mockImplementation(() => new Promise((done) => { release = done; }));
    render(<NoticeWizard access={ACCESS} years={YEARS} revision={0} onChange={vi.fn()} />);
    await screen.findByRole("heading", { name: "Controlla e conferma" });
    expect(screen.queryByRole("region", { name: "Bozze da creare" })).not.toBeInTheDocument();
    cleanup();
    await act(async () => { release(plan); });
    expect(document.body).toHaveTextContent("");
  });

  it("goes back and forth between the sending and the preparation", async () => {
    await show();
    step(/Torna all'invio/);
    expect(screen.getByRole("region", { name: "Invio degli avvisi" })).toBeInTheDocument();
    expect(screen.getByText(/Bozze ancora da confermare: 1/)).toBeInTheDocument();
    step(/Prepara altri avvisi/);
    for (const box of screen.getAllByRole("checkbox").slice(0, 2)) fireEvent.click(box);
    step(/Torna all'invio/);
    // The sending does not depend on the years being prepared.
    expect(screen.getByText(/Bozze ancora da confermare: 1/)).toBeInTheDocument();
    step(/Controlla e conferma/);
    expect(await screen.findByRole("button", { name: "Conferma 1 avvisi" })).toBeInTheDocument();
    step(/Vai all'invio/);
    expect(screen.getByRole("heading", { name: "L'invio degli avvisi" })).toBeInTheDocument();
  });

  it("starts from empty texts when the year has none", async () => {
    const empty = { ...YEARS[0], notice_text: null, notice_text_ente: null, notice_text_privato: null, payment_text: null };
    await show(ACCESS, [empty as unknown as typeof YEARS[0]]);
    step(/Avanti: il testo/);
    expect(screen.getByLabelText("Testo: Comuni")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Vedi l'anteprima" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Avanti: controlla e conferma" })).toBeDisabled();
  });
});
