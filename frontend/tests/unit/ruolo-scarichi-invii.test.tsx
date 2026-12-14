import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ScarichiPage from "@/app/ruolo/scarichi/page";
import { ApiError } from "@/lib/api/core";
import { availability, UNAVAILABLE } from "@/components/ruolo/scarichi/notice-dispatch";
import { YearDetail } from "@/components/ruolo/scarichi/year-detail";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), uploadScarichiForm: vi.fn(), downloadScarichi: vi.fn(), previewScarichi: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ruolo-scarichi-api", () => api);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

// Invented data only: codes, names and addresses do not belong to anybody.
const YEAR = {
  year: 2024, closed: false, amount: "2000", amount_source: null, act_reference: null, notice_text: null, notice_text_ente: null, notice_text_privato: null, payment_text: null,
  notices_cleared: true, clearance_note: "nota", areas: 1, unverified: 0, surface: "1", payers: 2, held: 0, runs: [], approved_run_id: null,
};
const PAYER = { tax_code: "80000000011", name: "Comune Finto", subject_id: "s1", pec: null, address: null, city: null, cap: null, hold_reason: null, requested_amount: null, requested_reference: null };
const DETAIL = { ...YEAR, payer_rows: [PAYER, { ...PAYER, tax_code: "00000000022", name: "Ente Strade" }], indexes: [], imports: [] };
const FILE = {
  id: "f1", year: 2024, tax_code: PAYER.tax_code, kind: "detail", filename: "finto_dettaglio_aree.pdf", source_archive: "lotto.zip", sha256: "h",
  size: 10, pages: 3, match_method: "tax_code", match_note: null as string | null, superseded_by: null, created_at: "2026-12-01T10:00:00Z",
};
const FILES = { items: [
  FILE,
  { ...FILE, id: "f2", tax_code: null, kind: "map", filename: "orfana.pdf", source_archive: null, match_method: null, match_note: "Nessun dettaglio aree con lo stesso nome" },
  { ...FILE, id: "f3", kind: "other", filename: "altro.pdf", match_method: "strano" },
] };
const RECIPIENT = {
  tax_code: PAYER.tax_code, name: PAYER.name, subject_id: "s1", pec: "excel@example.test", utenze_pec: "utenze@example.test", utenze_email: "info@example.test",
  pec_status: "different", address: "Via Finta 1", city: "Paese", cap: "00000", province: "XX", postal_ready: true, suggested_province: null, attachments: { detail: 1, map: 2, other: 0 }, hold_reason: "riesame", extra_pecs: [] as unknown[],
};
const RECIPIENTS = { pec_status: { different: 1, unlinked: 1 }, items: [
  RECIPIENT,
  { ...RECIPIENT, tax_code: "00000000022", name: "Ente Strade", subject_id: null, pec: null, utenze_pec: null, utenze_email: null, pec_status: "unlinked", address: null, city: null, cap: null, province: null, postal_ready: false, hold_reason: null },
  { ...RECIPIENT, tax_code: "00000000044", name: "Ditta Finta", pec_status: "same", address: "Via Due 2", city: "Paese", cap: "00000", province: null, suggested_province: "OR", postal_ready: false, hold_reason: null },
  { ...RECIPIENT, tax_code: "00000000033", name: "Ente Parziale", pec_status: "same", address: null, cap: null, postal_ready: false, hold_reason: null },
] };
const PLANS = { confirmed: false, items: [
  { tax_code: "00000000022", name: "Ente Strade", action: "create_company" },
  { tax_code: "RSSMRA80A01H501U", name: "Rossi Mario", action: "create_person", surname: "Rossi", first_name: "Mario" },
  { tax_code: "00000000044", name: "Collegato", action: "link", subject_id: "s9" },
  { tax_code: "XX", name: "Errato", action: "manual", note: "Codice non valido" },
] };
const NOTICE = {
  id: "n1", notice_number: null as string | null, register_document_id: null, tax_code: PAYER.tax_code, name: PAYER.name, total: "10", status: "draft", sha256: "x",
  protocol_reference: null as string | null, cancel_reason: null, positions: [{ year: 2024, amount: "10" }], attachments: undefined as unknown,
};
const NOTICES = { items: [
  NOTICE,
  { ...NOTICE, id: "n2", notice_number: "220262400001", status: "final", protocol_reference: "1/2026", register_document_id: "d1", attachments: [FILE, { ...FILE, id: "f4", kind: "map", pages: 1 }] },
  { ...NOTICE, id: "n4", tax_code: "00000000022", status: "final", protocol_reference: "3/2026", attachments: [] },
  { ...NOTICE, id: "n5", notice_number: "220262400002", status: "final" },
] };
const DELIVERY = {
  notification_state: "nessuna_evidenza",
  pec: { recipient: null, blocker: "PEC da decidere" },
  channels: {
    pec: [{ id: "m1", channel: "pec", state: "draft", recipient: "excel@example.test", last_event: null, last_receipt: { kind: "delivered", at: "2026-12-09" } }],
    email: [{ id: "m2", channel: "email", state: "queued", recipient: null, last_event: null, last_receipt: null }],
    poste: [{ id: "p1", lot_id: "l1", status: "draft", tracking_number: "RR000" }, { id: "p2", lot_id: "l1", status: "draft", tracking_number: null }],
  },
};

let responses: Record<string, unknown>;

function grant(...keys: string[]) {
  session.mockReturnValue({ status: "ready", token: "token", grantedSectionKeys: keys.map((key) => `ruolo.scarichi.${key}`) });
}

beforeEach(() => {
  grant("view", "manage", "approve");
  responses = {
    "/years": { items: [YEAR] }, "/years/2024": DETAIL, "/years/2024/attachments": FILES, "/years/2024/recipients": RECIPIENTS, "/notices": NOTICES,
    "/notices/n2/delivery": DELIVERY, "/notices/n4/delivery": new ApiError("Not Found", undefined, 404),
  };
  api.readScarichi.mockImplementation(async (_token: string, path: string) => {
    const value = responses[path];
    if (value instanceof Error) throw value;
    return value;
  });
  api.sendScarichi.mockResolvedValue({});
  api.previewScarichi.mockResolvedValue(undefined);
});

function showYears() {
  render(<ScarichiPage />);
  fireEvent.click(screen.getByRole("tab", { name: "Gestione dati" }));
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function openInvii() {
  showYears();
  fireEvent.click(await screen.findByRole("button", { name: "2024" }));
  fireEvent.click(await screen.findByRole("tab", { name: "Invii" }));
  return { files: await screen.findByRole("region", { name: "Allegati" }), recipients: await screen.findByRole("region", { name: "Destinatari 2024" }) };
}

async function openNotices() {
  render(<ScarichiPage />);
  fireEvent.click(await screen.findByRole("tab", { name: "Avvisi" }));
  await screen.findByText("220262400001");
}

const sent = (method: string, path: string, body?: unknown) => waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("token", method, path, ...(body === undefined ? [] : [body])));

describe("attachments", () => {
  it("lists, filters, previews, assigns and withdraws files", async () => {
    const { files } = await openInvii();
    await within(files).findByText("finto_dettaglio_aree.pdf");
    expect(within(files).getAllByText("da lotto.zip")).toHaveLength(2);
    expect(within(files).getByText("CF/P.IVA nel testo")).toBeInTheDocument();
    expect(within(files).getByText("strano")).toBeInTheDocument();
    expect(within(files).getByText("Nessun dettaglio aree con lo stesso nome")).toBeInTheDocument();
    fireEvent.click(within(files).getByLabelText("Solo non abbinati"));
    expect(within(files).queryByText("finto_dettaglio_aree.pdf")).toBeNull();
    expect(within(files).getByText("Non abbinato")).toBeInTheDocument();
    fireEvent.click(within(files).getByLabelText("Solo non abbinati"));

    fireEvent.click(within(files).getAllByRole("button", { name: "Anteprima" })[0]);
    await waitFor(() => expect(api.previewScarichi).toHaveBeenCalledWith("token", "/attachments/f1/pdf"));

    const rows = within(files).getAllByRole("row");
    fireEvent.click(within(rows[2]).getByRole("button", { name: "Assegna" }));
    fireEvent.change(within(rows[2]).getByLabelText("Contribuente per orfana.pdf"), { target: { value: "00000000022" } });
    fireEvent.change(within(rows[2]).getByLabelText("Tipo per orfana.pdf"), { target: { value: "other" } });
    fireEvent.click(within(rows[2]).getByRole("button", { name: "Salva abbinamento" }));
    await sent("PUT", "/attachments/f2", { tax_code: "00000000022", kind: "other" });
    await waitFor(() => expect(within(rows[2]).getByRole("button", { name: "Assegna" })).toBeInTheDocument());

    fireEvent.click(within(rows[1]).getByRole("button", { name: "Assegna" }));
    fireEvent.change(within(rows[1]).getByLabelText(`Contribuente per ${FILE.filename}`), { target: { value: "" } });
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Salva abbinamento" }));
    await sent("PUT", "/attachments/f1", { tax_code: null, kind: "detail" });
    await waitFor(() => expect(within(rows[1]).getByRole("button", { name: "Assegna" })).toBeInTheDocument());
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Assegna" }));
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(within(rows[3]).getByRole("button", { name: "Ritira" }));
    fireEvent.click(within(rows[3]).getByRole("button", { name: "Chiudi" }));
    fireEvent.click(within(rows[3]).getByRole("button", { name: "Ritira" }));
    fireEvent.click(within(rows[3]).getByRole("button", { name: "Conferma ritiro" }));
    await sent("DELETE", "/attachments/f3");
  });

  it("uploads one file per request and reports progress and failures", async () => {
    let release: (value: unknown) => void = () => undefined;
    api.uploadScarichiForm
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockRejectedValueOnce(new Error("file oltre 120 MB"))
      .mockResolvedValueOnce({ items: [{ filename: "c.pdf", error: null }] });
    const { files } = await openInvii();
    const input = files.querySelector("input[type=file]") as HTMLInputElement;
    const first = new File(["%PDF"], "a.zip");
    const second = new File(["%PDF"], "b.pdf");
    fireEvent.change(input, { target: { files: [first, second] } });
    expect(await within(files).findByRole("status")).toHaveTextContent("Caricamento 1 di 2: a.zip");
    expect(api.uploadScarichiForm).toHaveBeenCalledWith("token", "/years/2024/attachments", { files: first });
    const zone = within(files).getByTestId("upload-drop");
    fireEvent.drop(zone, { dataTransfer: { files: [new File(["x"], "ignorato.pdf")] } });
    await act(async () => release({ items: [{ filename: "uno.pdf", error: null }, { filename: "rotto.pdf", error: "PDF non leggibile" }] }));
    await waitFor(() => expect(within(files).getByRole("status")).toHaveTextContent("Caricati 2 file: 1 PDF registrati, 2 errori."));
    expect(within(files).getByRole("alert")).toHaveTextContent("rotto.pdf: PDF non leggibile");
    expect(within(files).getByRole("alert")).toHaveTextContent("b.pdf: file oltre 120 MB");
    expect(api.uploadScarichiForm).toHaveBeenCalledTimes(2);

    fireEvent.dragOver(zone);
    expect(zone.className).toContain("border-emerald-500");
    fireEvent.dragLeave(zone);
    expect(zone.className).not.toContain("border-emerald-500");
    fireEvent.dragOver(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [new File(["x"], "c.pdf")] } });
    await waitFor(() => expect(within(files).getByRole("status")).toHaveTextContent("Caricati 1 file: 1 PDF registrati, 0 errori."));
    expect(within(files).queryByRole("alert")).toBeNull();
    fireEvent.change(input, { target: { files: null } });
    await waitFor(() => expect(within(files).getByRole("status")).toHaveTextContent("Caricati 0 file"));
  });

  it("keeps a read-only user to the list and the preview", async () => {
    const open = async () => {
      render(<YearDetail access={{ token: "token", canManage: false, canApprove: false }} year={2024} revision={0} onChange={vi.fn()} />);
      fireEvent.click(await screen.findByRole("tab", { name: "Invii" }));
      return { files: await screen.findByRole("region", { name: "Allegati" }), recipients: await screen.findByRole("region", { name: "Destinatari 2024" }) };
    };
    responses["/years/2024/attachments"] = { items: [] };
    const { files } = await open();
    expect(await within(files).findByText("Nessun allegato.")).toBeInTheDocument();
    expect(files.querySelector("input[type=file]")).toBeNull();
    cleanup();
    responses["/years/2024/attachments"] = FILES;
    const view = await open();
    await within(view.files).findByText("orfana.pdf");
    expect(within(view.files).queryByRole("button", { name: /Assegna|Ritira/ })).toBeNull();
    expect(within(view.recipients).queryByRole("button", { name: /Crea|Usa PEC|Usa provincia/ })).toBeNull();
  });
});

describe("recipients", () => {
  it("shows PEC, address and attachments and decides different PEC addresses", async () => {
    const { recipients } = await openInvii();
    await within(recipients).findAllByText("Excel: excel@example.test");
    const summary = within(recipients).getByRole("list", { name: "Riepilogo PEC" });
    expect(summary).toHaveTextContent("PEC diverse 1");
    expect(summary).toHaveTextContent("Nessuna PEC 0");
    expect(within(recipients).getByText("Via Finta 1, 00000 Paese XX")).toBeInTheDocument();
    expect(within(recipients).getByText("Paese XX")).toBeInTheDocument();
    expect(within(recipients).getByText("—")).toBeInTheDocument();
    expect(within(recipients).getAllByText("Incompleto")).toHaveLength(3);
    expect(within(recipients).getByText("Manca: provincia")).toBeInTheDocument();
    expect(within(recipients).getByText("Manca: via, CAP, città, provincia")).toBeInTheDocument();
    fireEvent.click(within(recipients).getByRole("button", { name: "Usa provincia OR" }));
    fireEvent.change(within(recipients).getByLabelText("Motivazione: Usa provincia OR"), { target: { value: "comune di sede" } });
    fireEvent.click(within(recipients).getByRole("button", { name: "Conferma usa provincia or" }));
    await sent("PUT", "/years/2024/recipients/00000000044/province", { province: "OR", reason: "comune di sede" });
    expect(within(recipients).getByText("Sospeso: riesame")).toBeInTheDocument();
    expect(within(recipients).getAllByText("1 dettagli · 2 mappe · 0 altri")).toHaveLength(4);
    for (const [label, use] of [["Usa PEC Excel", "excel"], ["Usa PEC Utenze", "utenze"]]) {
      fireEvent.click(within(recipients).getByRole("button", { name: label }));
      fireEvent.change(within(recipients).getByLabelText(`Motivazione: ${label}`), { target: { value: "verificata" } });
      fireEvent.click(within(recipients).getByRole("button", { name: `Conferma ${label.toLowerCase()}` }));
      await sent("POST", "/years/2024/recipients/80000000011/pec", { use, reason: "verificata" });
    }
  });

  it("previews subjects and creates them only on confirmation", async () => {
    api.sendScarichi.mockResolvedValueOnce(PLANS).mockResolvedValueOnce({ ...PLANS, confirmed: true }).mockResolvedValueOnce({ items: [], confirmed: false });
    const { recipients } = await openInvii();
    fireEvent.click(await within(recipients).findByRole("button", { name: "Crea/collega anagrafiche" }));
    const preview = await within(recipients).findByRole("region", { name: "Anteprima anagrafiche" });
    await sent("POST", "/years/2024/recipients/subjects", { confirm: false });
    expect(within(preview).getAllByText("Rossi Mario")).toHaveLength(2);
    expect(within(preview).getByText("Codice non valido")).toBeInTheDocument();
    expect(within(preview).getByText("s9")).toBeInTheDocument();
    expect(within(preview).getByText("Da creare a mano in Utenze")).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: "Conferma (3)" }));
    await sent("POST", "/years/2024/recipients/subjects", { tax_codes: ["00000000022", "RSSMRA80A01H501U", "00000000044"], confirm: true });
    expect(await within(recipients).findByRole("status")).toHaveTextContent("Anagrafiche create o collegate: 3.");
    expect(within(recipients).queryByRole("region", { name: "Anteprima anagrafiche" })).toBeNull();

    fireEvent.click(within(recipients).getByRole("button", { name: "Crea/collega anagrafiche" }));
    const empty = await within(recipients).findByRole("region", { name: "Anteprima anagrafiche" });
    expect(within(empty).getByText("Tutti i contribuenti sono già collegati.")).toBeInTheDocument();
    expect(within(empty).getByRole("button", { name: "Conferma (0)" })).toBeDisabled();
    fireEvent.click(within(empty).getByRole("button", { name: "Annulla" }));
    expect(within(recipients).queryByRole("region", { name: "Anteprima anagrafiche" })).toBeNull();
  });
});

const EXTRA = {
  id: "e1", tax_code: PAYER.tax_code, address: "liquidatore@pec.example.test", label: "Liquidatore", reference: "Nota 12/2026", reason: "Liquidazione",
  state: "active", actor_id: 1, created_at: "2026-12-14", revoked_by: null, revoked_at: null, revoke_reason: null,
};

describe("additional PECs", () => {
  it("adds an additional PEC with role, reference and reason, and revokes it with a reason", async () => {
    responses["/years/2024/recipients"] = { ...RECIPIENTS, items: [
      { ...RECIPIENT, extra_pecs: [EXTRA] },
      { ...RECIPIENT, tax_code: "00000000022", name: "Ente Pieno", extra_pecs: [EXTRA, { ...EXTRA, id: "e2" }, { ...EXTRA, id: "e3" }] },
    ] };
    const { recipients } = await openInvii();
    expect(await within(recipients).findAllByText("Rif. Nota 12/2026")).toHaveLength(4);
    expect(within(recipients).getAllByRole("button", { name: "Aggiungi PEC" })).toHaveLength(1);
    fireEvent.click(within(recipients).getAllByRole("button", { name: "Ritira liquidatore@pec.example.test" })[0]);
    fireEvent.change(within(recipients).getByLabelText("Motivazione: Ritira liquidatore@pec.example.test"), { target: { value: "chiusa" } });
    fireEvent.click(within(recipients).getByRole("button", { name: "Conferma ritira liquidatore@pec.example.test" }));
    await sent("DELETE", "/extra-pecs/e1", { reason: "chiusa" });
    fireEvent.click(within(recipients).getByRole("button", { name: "Aggiungi PEC" }));
    const form = within(recipients).getByRole("form", { name: "Nuova PEC aggiuntiva per Comune Finto" });
    fireEvent.click(within(form).getByRole("button", { name: "Annulla" }));
    fireEvent.click(within(recipients).getByRole("button", { name: "Aggiungi PEC" }));
    const again = within(recipients).getByRole("form", { name: "Nuova PEC aggiuntiva per Comune Finto" });
    const values: [string, string][] = [["Indirizzo PEC", " curatore@pec.example.test "], ["Ruolo (es. Liquidatore)", "Curatore"], ["Riferimento del documento", "Sentenza 3/2026"], ["Motivo", "Fallimento"]];
    for (const [label, value] of values) fireEvent.change(within(again).getByLabelText(label), { target: { value } });
    fireEvent.click(within(again).getByRole("button", { name: "Salva la PEC aggiuntiva" }));
    await sent("POST", "/recipients/80000000011/extra-pecs", { address: "curatore@pec.example.test", label: "Curatore", reference: "Sentenza 3/2026", reason: "Fallimento" });
    await waitFor(() => expect(within(recipients).queryByRole("form")).toBeNull());
  });

  it("shows additional PECs to users who cannot approve, without commands", async () => {
    responses["/years/2024/recipients"] = { ...RECIPIENTS, items: [{ ...RECIPIENT, extra_pecs: [EXTRA] }] };
    render(<YearDetail access={{ token: "token", canManage: true, canApprove: false }} year={2024} revision={0} onChange={vi.fn()} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Invii" }));
    const recipients = await screen.findByRole("region", { name: "Destinatari 2024" });
    expect(await within(recipients).findByText("Rif. Nota 12/2026")).toBeInTheDocument();
    expect(within(recipients).queryByRole("button", { name: "Aggiungi PEC" })).toBeNull();
    expect(within(recipients).queryByRole("button", { name: /^Ritira/ })).toBeNull();
  });
});

describe("notice dispatch", () => {
  it("shows numbers, frozen attachments and delivery state", async () => {
    await openNotices();
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByText("—", { selector: "td" })).toBeInTheDocument();
    fireEvent.click(within(rows[2]).getByRole("button", { name: "Planimetria" }));
    await waitFor(() => expect(api.previewScarichi).toHaveBeenCalledWith("token", "/attachments/f4/pdf"));
    expect(within(rows[2]).getByText("Dettaglio aree")).toBeInTheDocument();

    fireEvent.click(within(rows[2]).getByRole("button", { name: "Consegna" }));
    expect(within(rows[2]).getByRole("status")).toHaveTextContent("Caricamento consegna");
    const delivery = await within(rows[2]).findByLabelText("Stato consegna");
    expect(delivery).toHaveTextContent("Notifica: nessuna_evidenza");
    expect(delivery).toHaveTextContent("PEC: draft a excel@example.test · ricevuta delivered");
    expect(delivery).toHaveTextContent("PEC: PEC da decidere");
    expect(within(delivery).getByRole("link", { name: "PEC" })).toHaveAttribute("href", "/ruolo/scarichi/comunicazioni/m1");
    expect(delivery).toHaveTextContent("EMAIL: queued");
    expect(delivery).toHaveTextContent("Raccomandata: draft, RR000");
    fireEvent.click(within(rows[2]).getByRole("button", { name: "Consegna" }));
    expect(within(rows[2]).queryByLabelText("Stato consegna")).toBeNull();

    fireEvent.click(within(rows[3]).getByRole("button", { name: "Consegna" }));
    expect(await within(rows[3]).findByRole("alert")).toHaveTextContent(UNAVAILABLE);
    responses["/notices/n4/delivery"] = { notification_state: null, pec: { recipient: "a@example.test", blocker: null }, channels: { pec: [], email: [], poste: [] } };
    cleanup();
    await openNotices();
    fireEvent.click(within(screen.getAllByRole("row")[3]).getByRole("button", { name: "Consegna" }));
    const empty = await screen.findByLabelText("Stato consegna");
    expect(empty).toHaveTextContent("Notifica: nessuna evidenza");
    expect(empty).toHaveTextContent("Nessun invio preparato.");
  });

  it("prepares PEC drafts and registered-mail lots and points to the owning pages", async () => {
    await openNotices();
    expect(screen.getByText(/GAIA prepara soltanto/)).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox", { name: /per raccomandata/ })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Prepara PEC" })).toHaveLength(2);
    api.sendScarichi.mockResolvedValueOnce({ id: "m7" }).mockResolvedValueOnce({ id: "m8" });
    fireEvent.click(screen.getAllByRole("button", { name: "Prepara PEC" })[0]);
    await sent("POST", "/notices/n2/pec", { channel: "pec" });
    expect(await screen.findByRole("status")).toHaveTextContent("Bozza PEC creata per 220262400001");
    expect(screen.getByRole("link", { name: "Apri la bozza" })).toHaveAttribute("href", "/ruolo/scarichi/comunicazioni/m7");

    fireEvent.change(screen.getByLabelText("Canale per «Prepara PEC»"), { target: { value: "email" } });
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Prepara PEC" })[1]).toBeEnabled());
    fireEvent.click(screen.getAllByRole("button", { name: "Prepara PEC" })[1]);
    await sent("POST", "/notices/n4/pec", { channel: "email" });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Bozza email creata per 00000000022"));
    expect(screen.getByRole("link", { name: "Apri la bozza" })).toHaveAttribute("href", "/ruolo/scarichi/comunicazioni/m8");

    const lot = screen.getByRole("button", { name: "Prepara raccomandate (0)" });
    expect(lot).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Seleziona 220262400001 per raccomandata"));
    fireEvent.click(screen.getByLabelText("Seleziona 00000000022 per raccomandata"));
    fireEvent.click(screen.getByLabelText("Seleziona 00000000022 per raccomandata"));
    fireEvent.click(screen.getByLabelText("Seleziona 00000000022 per raccomandata"));
    fireEvent.click(screen.getByLabelText("Includi le mappe nelle raccomandate"));
    fireEvent.change(screen.getByLabelText("Titolo del lotto (facoltativo)"), { target: { value: " Scarichi 2024 " } });
    fireEvent.change(screen.getByLabelText("Raccomandate a"), { target: { value: "both" } });
    api.sendScarichi.mockResolvedValueOnce({ items: [{}, {}, {}] });
    fireEvent.click(screen.getByRole("button", { name: "Prepara raccomandate (2)" }));
    await sent("POST", "/poste/lots", { notice_ids: ["n2", "n4"], include_maps: false, addresses: "both", title: "Scarichi 2024" });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Lotto di 3 raccomandate creato"));
    expect(screen.getByRole("link", { name: "Apri Posta Online" })).toHaveAttribute("href", "/ruolo/tributi/solleciti/poste");
    expect(screen.getByRole("button", { name: "Prepara raccomandate (0)" })).toBeDisabled();
    expect(screen.getByLabelText("Titolo del lotto (facoltativo)")).toHaveValue("");

    fireEvent.click(screen.getByLabelText("Seleziona 220262400001 per raccomandata"));
    fireEvent.change(screen.getByLabelText("Raccomandate a"), { target: { value: "second" } });
    api.sendScarichi.mockResolvedValueOnce({ items: [{}] });
    fireEvent.click(screen.getByRole("button", { name: "Prepara raccomandate (1)" }));
    await sent("POST", "/poste/lots", { notice_ids: ["n2"], include_maps: false, addresses: "second", title: null });
  });

  it("reports routes that the backend does not offer yet", async () => {
    api.sendScarichi.mockRejectedValueOnce(new ApiError("Not Found", undefined, 404)).mockRejectedValueOnce(new ApiError("Avviso non protocollato", undefined, 409));
    await openNotices();
    fireEvent.click(screen.getAllByRole("button", { name: "Prepara PEC" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(UNAVAILABLE);
    fireEvent.click(screen.getByLabelText("Seleziona 220262400001 per raccomandata"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Prepara raccomandate (1)" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Prepara raccomandate (1)" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Avviso non protocollato"));
    expect(screen.queryByRole("link")).toBeNull();
    expect(availability("Method Not Allowed")).toBe(UNAVAILABLE);
  });

  it("hides dispatch commands from users who cannot approve", async () => {
    grant("view");
    await openNotices();
    expect(screen.queryByRole("button", { name: /Prepara/ })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Consegna" })).toHaveLength(2);
  });
});
