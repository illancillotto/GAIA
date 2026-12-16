import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bodyText } from "@/components/ruolo/scarichi/pec-preview";
import { NoticePreview } from "@/components/ruolo/scarichi/notice-preview";
import { PecTestSection } from "@/components/ruolo/scarichi/pec-test-section";
import type { PecPreview, PecTest, PecTestOptions, ScarichiNotice } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), downloadScarichi: vi.fn(), readScarichiPdf: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);

const NOTICE: ScarichiNotice = {
  id: "n1", notice_number: null, register_document_id: null, tax_code: "00000000011", name: "Comune (prova)", total: "50", status: "draft",
  sha256: "x", protocol_reference: null, cancel_reason: null, positions: [{ year: 2024, amount: "50" }],
};
const ACCOUNT = { id: "a1", name: "PEC scarichi", sender: "scarichi@pec.example.org", display_name: "Consorzio", paused: false, max_bytes: 104857600 };
const FILE = { id: null, filename: "avviso_scarichi_BOZZA_00000000011.pdf", sha256: "a".repeat(64), size: 2097152, pages: 2, mime_type: "application/pdf" };
const ENTRY = { position: 1, id: "f1", filename: "01_Planimetria.pdf", sha256: "b".repeat(64), size: 1048576, mime_type: "application/pdf" };
const PREVIEW: PecPreview = {
  notice: { id: "n1", status: "draft", notice_number: null, tax_code: "00000000011", name: "Comune (prova)", frozen: false },
  account: ACCOUNT, official_recipient: "comune@pec.example.org", official_recipient_issue: null,
  template: { id: "t1", version: 3 }, subject: "Avviso di pagamento n. BOZZA / NON PROTOCOLLATO", body: "Spett.le Comune (prova),\n\ntesto.",
  packaging: "pdf_zip_v1", primary: FILE, files: [{ ...ENTRY, pages: 1 }],
  package: { filename: "allegati_avviso_BOZZA_00000000011.zip", size: 1048700, sha256: "c".repeat(64), entries: [ENTRY] },
  sizes: { sources: 3145728, mime: 4300000, max_bytes: 104857600 }, blocks: [], preview_fingerprint: "d".repeat(64),
};
const OPTIONS: PecTestOptions = { enabled: true, reason: null, recipients: ["collaudo@pec.example.org", "altro@pec.example.org"], accounts: [ACCOUNT] };
const TEST: PecTest = {
  id: "x1", notice_id: "n1", created_at: "2026-12-14T08:00:00Z", actor: "claudia", account_id: "a1", recipient: "collaudo@pec.example.org",
  notice_status: "draft", state: "submitted", state_label: "Inviata, in attesa delle ricevute", error_code: null, subject: "[TEST GAIA – NON È UNA NOTIFICA] Avviso",
  package_sha256: "c".repeat(64), mime_size: 4300000, snapshot_fingerprint: "e".repeat(64),
};

let preview: PecPreview;
let options: PecTestOptions;
let tests: PecTest[];
let detail: PecTest;

function route(path: string) {
  if (path.includes("/pec/preview")) return preview;
  if (path.endsWith("/pec/test-options")) return options;
  if (path.endsWith("/pec/tests")) return { items: tests };
  return detail;
}

beforeEach(() => {
  preview = PREVIEW;
  options = OPTIONS;
  tests = [];
  detail = { ...TEST, receipts: [{ id: "r1", kind: "accepted", created_at: "2026-12-14T08:01:00Z", occurred_at: null, reason: null }] };
  api.readScarichi.mockImplementation(async (_token: string, path: string) => route(path));
  api.readScarichiPdf.mockResolvedValue(new Blob());
  api.downloadScarichi.mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => "blob:avviso");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

function show(canApprove = true) {
  return render(<NoticePreview token="t" notices={[NOTICE]} id="n1" onSelect={vi.fn()} onClose={vi.fn()} canApprove={canApprove} />);
}
async function openPec() {
  show();
  fireEvent.click(screen.getByRole("tab", { name: "Anteprima PEC" }));
  return screen.findByRole("region", { name: "Contenuto della PEC" });
}
const reads = (suffix: string) => api.readScarichi.mock.calls.filter((call) => String(call[1]).endsWith(suffix)).length;

describe("Anteprima PEC", () => {
  it("is offered to approvers only and never sends anything when opened", async () => {
    show(false);
    expect(screen.queryByRole("tablist")).toBeNull();
    cleanup();
    show();
    const tabs = screen.getByRole("tablist", { name: "Viste dell'avviso" });
    expect(within(tabs).getByRole("tab", { name: "Avviso" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(within(tabs).getByRole("tab", { name: "Anteprima PEC" }));
    expect(screen.getByRole("status")).toHaveTextContent("Preparazione dell'anteprima");
    expect(await screen.findByText(PREVIEW.subject)).toBeInTheDocument();
    expect(api.sendScarichi).not.toHaveBeenCalled();
    fireEvent.click(within(tabs).getByRole("tab", { name: "Avviso" }));
    expect(await screen.findByTitle("Avviso Comune (prova)")).toBeInTheDocument();
  });

  it("shows sender, official recipient, text, files, sizes and the draft warning", async () => {
    const region = await openPec();
    for (const text of ["scarichi@pec.example.org", "comune@pec.example.org", "Messaggio comune, versione 3", "4,1 MB su 100 MB", "non sono ancora congelati", "01_Planimetria.pdf", "allegati_avviso_BOZZA_00000000011.zip", "Spett.le Comune (prova),"]) {
      expect(region).toHaveTextContent(text);
    }
    expect(within(region).getByText("2 MB")).toHaveAttribute("title", `SHA-256 ${"a".repeat(64)}`);
    expect(screen.queryByRole("list", { name: "Cosa blocca la prova" })).toBeNull();
    expect(screen.queryByLabelText("Account PEC")).toBeNull();
    fireEvent.click(within(region).getByRole("button", { name: "Scarica lo ZIP" }));
    expect(api.downloadScarichi).toHaveBeenCalledWith("t", "/notices/n1/pec/preview/zip?account_id=a1", "allegati_avviso_BOZZA_00000000011.zip");
    api.downloadScarichi.mockRejectedValueOnce(new Error("ZIP non disponibile"));
    fireEvent.click(within(region).getByRole("button", { name: "Scarica lo ZIP" }));
    expect(await within(region).findByRole("alert")).toHaveTextContent("ZIP non disponibile");
    expect(screen.getByText("Nessuna PEC di prova per questo avviso.")).toBeInTheDocument();
  });

  it("explains what blocks a test and lets the approver choose the account", async () => {
    preview = {
      ...PREVIEW, notice: { ...PREVIEW.notice, frozen: true }, template: null, official_recipient: null, official_recipient_issue: "Contribuente senza PEC: usare la raccomandata",
      package: null, files: [], sizes: { ...PREVIEW.sizes, mime: null }, blocks: ["Messaggio PEC non salvato"],
      body: `GAIA-BLOCKS/1\n${JSON.stringify([{ kind: "logo" }, { kind: "paragraph", text: "Primo" }, { kind: "paragraph", text: "Secondo" }])}`,
    };
    options = { ...OPTIONS, accounts: [ACCOUNT, { ...ACCOUNT, id: "a2", name: "Altra PEC", sender: "altra@pec.example.org" }] };
    const region = await openPec();
    for (const text of ["Contribuente senza PEC: usare la raccomandata", "Testo proposto, non ancora salvato", "Oltre il limite su 100 MB", "Nessun allegato oltre l'avviso", "Primo Secondo"]) {
      expect(region).toHaveTextContent(text);
    }
    expect(region).not.toHaveTextContent("non sono ancora congelati");
    expect(within(region).queryByRole("button", { name: "Scarica lo ZIP" })).toBeNull();
    expect(within(screen.getByRole("list", { name: "Cosa blocca la prova" })).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Invia una PEC di prova" })).toBeDisabled();
    expect(screen.getByText(/Risolvi prima i punti indicati sopra/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Account PEC"), { target: { value: "a2" } });
    await waitFor(() => expect(api.readScarichi).toHaveBeenCalledWith("t", "/notices/n1/pec/preview?account_id=a2"));
  });

  it("keeps tests off with the server's reason and reports loading errors", async () => {
    options = { ...OPTIONS, enabled: false, reason: "PEC di prova disabilitate sul server", recipients: [] };
    await openPec();
    expect(screen.getByRole("button", { name: "Invia una PEC di prova" })).toBeDisabled();
    expect(screen.getByText("Prova non disponibile: PEC di prova disabilitate sul server")).toBeInTheDocument();
    cleanup();
    api.readScarichi.mockImplementation(async (_token: string, path: string) => {
      if (path.includes("/pec/preview")) throw new Error("Avviso annullato");
      return route(path);
    });
    show();
    fireEvent.click(screen.getByRole("tab", { name: "Anteprima PEC" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Avviso annullato");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("PEC di prova", () => {
  it("asks for an allowlisted recipient and an explicit confirmation, then sends once", async () => {
    let answer: (test: PecTest) => void = () => undefined;
    api.sendScarichi.mockReturnValueOnce(new Promise<PecTest>((resolve) => { answer = resolve; }));
    await openPec();
    fireEvent.click(screen.getByRole("button", { name: "Invia una PEC di prova" }));
    const dialog = screen.getByRole("dialog", { name: "PEC di prova" });
    expect(within(dialog).getByRole("note")).toHaveTextContent("è una PEC reale");
    expect(dialog).toHaveTextContent("ZIP con 1 allegati");
    expect(dialog).toHaveTextContent("Peso: 4,1 MB");
    expect(screen.getByRole("button", { name: "Invia una PEC di prova" })).toBeDisabled();
    const submit = within(dialog).getByRole("button", { name: "Invia la PEC di prova" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Destinatario di prova"), { target: { value: "altro@pec.example.org" } });
    fireEvent.click(within(dialog).getByLabelText("Ho capito che parte una PEC reale di prova"));
    expect(submit).toBeEnabled();
    fireEvent.submit(dialog);
    fireEvent.submit(dialog);
    expect(api.sendScarichi).toHaveBeenCalledTimes(1);
    const [, method, path, body] = api.sendScarichi.mock.calls[0];
    expect([method, path]).toEqual(["POST", "/notices/n1/pec/test"]);
    expect(body).toMatchObject({ account_id: "a1", recipient: "altro@pec.example.org", expected_preview_fingerprint: "d".repeat(64) });
    expect(body.idempotency_key).toMatch(/^prova-/);
    expect(within(dialog).getByRole("button", { name: "Invio in corso..." })).toBeDisabled();
    tests = [TEST];
    await act(async () => answer(TEST));
    expect(screen.queryByRole("dialog", { name: "PEC di prova" })).toBeNull();
    expect(await screen.findByText("Inviata, in attesa delle ricevute")).toBeInTheDocument();
  });

  it("sends to an address written by hand where the server allows it", async () => {
    api.sendScarichi.mockResolvedValue(TEST);
    options = { ...OPTIONS, free_recipient: true };
    await openPec();
    fireEvent.click(screen.getByRole("button", { name: "Invia una PEC di prova" }));
    const dialog = screen.getByRole("dialog", { name: "PEC di prova" });
    expect(within(dialog).queryByLabelText(/Indirizzo del collega/)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Destinatario di prova"), { target: { value: "altro" } });
    fireEvent.click(within(dialog).getByLabelText("Ho capito che parte una PEC reale di prova"));
    expect(within(dialog).getByRole("button", { name: "Invia la PEC di prova" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Indirizzo del collega/), { target: { value: " collega@pec.example.org " } });
    await act(async () => { fireEvent.submit(dialog); });
    expect(api.sendScarichi.mock.calls[0][3]).toMatchObject({ recipient: "collega@pec.example.org" });
    cleanup();
    options = { ...OPTIONS, recipients: [], free_recipient: true };
    await openPec();
    fireEvent.click(screen.getByRole("button", { name: "Invia una PEC di prova" }));
    expect(screen.getByLabelText(/Indirizzo del collega/)).toBeInTheDocument();
  });

  it("shows a refused test and can be cancelled", async () => {
    api.sendScarichi.mockRejectedValueOnce(new Error("Anteprima non più attuale"));
    preview = { ...PREVIEW, package: null };
    options = { ...OPTIONS, recipients: [] };
    await openPec();
    fireEvent.click(screen.getByRole("button", { name: "Invia una PEC di prova" }));
    const dialog = screen.getByRole("dialog", { name: "PEC di prova" });
    expect(dialog).toHaveTextContent("senza ZIP");
    fireEvent.click(within(dialog).getByLabelText("Ho capito che parte una PEC reale di prova"));
    expect(within(dialog).getByRole("button", { name: "Invia la PEC di prova" })).toBeDisabled();
    cleanup();
    options = OPTIONS;
    preview = PREVIEW;
    await openPec();
    fireEvent.click(screen.getByRole("button", { name: "Invia una PEC di prova" }));
    const again = screen.getByRole("dialog", { name: "PEC di prova" });
    fireEvent.click(within(again).getByLabelText("Ho capito che parte una PEC reale di prova"));
    fireEvent.click(within(again).getByRole("button", { name: "Invia la PEC di prova" }));
    expect(await within(again).findByRole("alert")).toHaveTextContent("Anteprima non più attuale");
    fireEvent.click(within(again).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("dialog", { name: "PEC di prova" })).toBeNull();
  });

  it("lists the tests with their state and receipts", async () => {
    tests = [{ ...TEST, state: "failed", state_label: "Non inviata", error_code: "scarichi_test_not_allowed" }];
    await openPec();
    const history = screen.getByRole("region", { name: "PEC di prova inviate" });
    expect(await within(history).findByText("Non inviata (scarichi_test_not_allowed)")).toBeInTheDocument();
    expect(history).toHaveTextContent("claudia · collaudo@pec.example.org");
    fireEvent.click(within(history).getByRole("button", { name: "Ricevute" }));
    expect(await within(history).findByRole("list", { name: "Ricevute della prova" })).toHaveTextContent("accepted");
    expect(api.readScarichi).toHaveBeenCalledWith("t", "/notices/n1/pec/tests/x1");
    detail = { ...TEST, receipts: [] };
    fireEvent.click(within(history).getByRole("button", { name: "Ricevute" }));
    expect(await within(history).findByText("Nessuna ricevuta finora.")).toBeInTheDocument();
    detail = { ...TEST };
    fireEvent.click(within(history).getByRole("button", { name: "Ricevute" }));
    expect(await within(history).findByText("Nessuna ricevuta finora.")).toBeInTheDocument();
    api.readScarichi.mockRejectedValueOnce(new Error("Prova non trovata"));
    fireEvent.click(within(history).getByRole("button", { name: "Ricevute" }));
    expect(await within(history).findByRole("alert")).toHaveTextContent("Prova non trovata");
  });

  it("asks again every 10 seconds while a test waits for its outcome", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    tests = [{ ...TEST, state: "queued", state_label: "In coda" }];
    const view = show();
    fireEvent.click(screen.getByRole("tab", { name: "Anteprima PEC" }));
    expect(await screen.findByText("In coda")).toBeInTheDocument();
    const before = reads("/pec/tests");
    tests = [{ ...TEST, state: "delivered", state_label: "Consegnata" }];
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(await screen.findByText("Consegnata")).toBeInTheDocument();
    expect(reads("/pec/tests")).toBe(before + 1);
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(reads("/pec/tests")).toBe(before + 1);
    tests = [{ ...TEST, state: "queued", state_label: "In coda" }];
    view.unmount();
  });

  it("reads the text of rich messages", () => {
    expect(bodyText("Semplice")).toBe("Semplice");
    expect(bodyText(`GAIA-BLOCKS/1\n${JSON.stringify([{ kind: "title", text: "A" }, { kind: "logo" }])}`)).toBe("A");
  });
});

describe("sezione PEC di prova", () => {
  it("loads nothing until a notice is chosen, then offers its test", async () => {
    const copy = { ...NOTICE, id: "n2", notice_number: "2024-2", recipient_name: "Erede (prova)" };
    render(<PecTestSection token="t" notices={[NOTICE, copy]} />);
    fireEvent.click(screen.getByRole("button", { name: "PEC di prova a un collega" }));
    const section = screen.getByRole("region", { name: "PEC di prova" });
    expect(api.readScarichi).not.toHaveBeenCalled();
    const choice = within(section).getByLabelText("Avviso da provare");
    expect(within(choice).getAllByRole("option").map((option) => option.textContent)).toEqual(["Scegli un avviso", "Comune (prova) · ", "Erede (prova) · 2024-2"]);
    fireEvent.change(choice, { target: { value: "n2" } });
    fireEvent.click(await within(section).findByRole("button", { name: "Invia una PEC di prova" }));
    expect(within(section).getByRole("dialog", { name: "PEC di prova" })).toHaveTextContent("Non arriva al contribuente");
    expect(api.readScarichi).toHaveBeenCalledWith("t", "/notices/n2/pec/preview");
    expect(api.sendScarichi).not.toHaveBeenCalled();
    fireEvent.change(choice, { target: { value: "" } });
    expect(within(section).queryByRole("button", { name: "Invia una PEC di prova" })).toBeNull();
    fireEvent.click(within(section).getByRole("button", { name: "Chiudi la prova" }));
    expect(screen.queryByRole("region", { name: "PEC di prova" })).toBeNull();
  });
});
