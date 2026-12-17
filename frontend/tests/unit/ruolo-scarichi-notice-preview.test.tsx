import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Practices } from "@/components/ruolo/scarichi/practices";
import type { NoticeCheck } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), downloadScarichi: vi.fn(), previewScarichi: vi.fn(), readScarichiPdf: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);

const PEC: NoticeCheck = { code: "pec_different", level: "high", label: "PEC diverse", message: "Excel: a@example.test. Utenze: b@example.test." };
const TEXT: NoticeCheck = { code: "text", level: "high", label: "Testo da completare", message: "Nel testo c'è una parte da completare" };
const HOLD: NoticeCheck = { code: "hold", level: "high", label: "Sospeso", message: "2023: riesame" };
const REVIEW = { category: "comune", subject_id: "s1", pec: "a@example.test", utenze_pec: "b@example.test", utenze_email: null, address: "VIA FINTA 1, 09170 FINTO OR", checks: [PEC, TEXT] };
const NOTICE = { id: "n1", notice_number: null as string | null, register_document_id: null, tax_code: "00000000011", name: "Comune (prova)", total: "50", status: "draft", sha256: "x", protocol_reference: null, cancel_reason: null, positions: [{ year: 2023, amount: "20" }, { year: 2024, amount: "30" }], review: REVIEW as unknown };
const VIEWER = { token: "t", canManage: false, canApprove: false };

let items: unknown[];

beforeEach(() => {
  items = [
    NOTICE,
    { ...NOTICE, id: "n2", name: "Ditta (prova)", status: "final", notice_number: "2024000001", review: { ...REVIEW, category: null, subject_id: null, checks: [HOLD, { ...HOLD, message: "2024: riesame" }, TEXT] } },
    { ...NOTICE, id: "n3", name: "Ente (prova)", review: undefined },
  ];
  api.readScarichi.mockImplementation(async (_token: string, path: string) => (path === "/notices" ? { items } : { message_saved: true, items: [{ notice_id: "n2", message: null, poste: null, blocker: null }] }));
  api.readScarichiPdf.mockResolvedValue(new Blob());
  URL.createObjectURL = vi.fn(() => "blob:avviso");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const panel = (revision = 0) => <Practices access={VIEWER} revision={revision} onChange={vi.fn()} nav={{ prepare: vi.fn(), drafts: vi.fn(), data: vi.fn(), fix: vi.fn() }} />;
async function open(position = 0) {
  fireEvent.click((await screen.findAllByTitle("Apri l'anteprima dell'avviso"))[position]);
  return screen.getByRole("dialog");
}

describe("notices to look at", () => {
  it("marks each payer and filters the list by what needs attention", async () => {
    const view = render(panel());
    const row = (await screen.findByText("Comune (prova)")).closest("tr") as HTMLElement;
    expect(within(row).getByText("PEC diverse")).toHaveAttribute("title", PEC.message);
    expect(within(row).queryByText("Testo da completare")).toBeNull();
    const filter = within(screen.getByRole("group", { name: "Da controllare" }));
    expect(filter.getByRole("button", { name: "Testo da completare (2)" })).toBeInTheDocument();
    const hold = filter.getByRole("button", { name: "Sospeso (1)" });
    fireEvent.click(hold);
    expect(hold).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Comune (prova)")).toBeNull();
    fireEvent.click(hold);
    expect(screen.getByText("Comune (prova)")).toBeInTheDocument();
    fireEvent.click(hold);
    fireEvent.click(filter.getByRole("button", { name: "Mostra tutti" }));
    expect(screen.getByText("Comune (prova)")).toBeInTheDocument();
    fireEvent.click(hold);
    items = [{ ...NOTICE, review: { ...REVIEW, checks: [] } }];
    view.rerender(panel(1));
    expect(await screen.findByText("Comune (prova)")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Da controllare" })).toBeNull();
  });
});

describe("points shared by every notice", () => {
  it("are counted above the list and not repeated on the rows", async () => {
    const files: NoticeCheck = { code: "attachments", level: "medium", label: "Allegati mancanti", message: "Non caricati: planimetria" };
    items = [{ ...NOTICE, review: { ...REVIEW, checks: [PEC, files] } }, { ...NOTICE, id: "n2", name: "Ditta (prova)", review: { ...REVIEW, checks: [files] } }];
    render(panel());
    const row = (await screen.findByText("Comune (prova)")).closest("tr") as HTMLElement;
    expect(within(row).getByText("PEC diverse")).toBeInTheDocument();
    expect(within(row).queryByText("Allegati mancanti")).toBeNull();
    expect(screen.getByRole("button", { name: "Allegati mancanti (2)" })).toBeInTheDocument();
  });
});

describe("notice preview", () => {
  it("shows the PDF with the payer's facts and moves between notices", async () => {
    render(panel());
    const dialog = await open();
    expect(dialog).toHaveAccessibleName("Anteprima avviso Comune (prova)");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Caricamento");
    expect(await screen.findByTitle("Avviso Comune (prova)")).toHaveAttribute("src", "blob:avviso#navpanes=0");
    expect(api.readScarichiPdf).toHaveBeenCalledWith("t", "/notices/n1/pdf");
    for (const text of [PEC.message, "Da risolvere", "VIA FINTA 1, 09170 FINTO OR", "b@example.test", "1 di 3"]) expect(dialog).toHaveTextContent(text);
    expect(within(dialog).getByRole("link", { name: "Apri la scheda in Utenze" })).toHaveAttribute("href", "/utenze/s1");
    expect(within(dialog).getByRole("button", { name: "Precedente" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Successivo" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("n. 2024000001");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:avviso");
    expect(screen.queryByRole("link", { name: "Apri la scheda in Utenze" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Successivo" }));
    expect(screen.getByText("Nessun punto da controllare.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Successivo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("2 di 3");
  });

  it("closes with the button or Escape and frees the page", async () => {
    render(panel());
    await open();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "a" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reports a PDF that cannot be read and ignores late answers", async () => {
    api.readScarichiPdf.mockRejectedValueOnce(new Error("Avviso non trovato"));
    render(panel());
    await open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Avviso non trovato");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    let answer: (blob: Blob) => void = () => undefined;
    let refuse: (error: Error) => void = () => undefined;
    api.readScarichiPdf.mockReturnValueOnce(new Promise<Blob>((resolve) => { answer = resolve; })).mockReturnValueOnce(new Promise<Blob>((_, reject) => { refuse = reject; }));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Successivo" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    answer(new Blob()); refuse(new Error("tardi"));
    await waitFor(() => expect(api.readScarichiPdf).toHaveBeenCalledTimes(3));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("notices addressed to a holder", () => {
  it("names the holder in the list and in the preview with its Utenze PEC", async () => {
    const holder = { recipient_name: "Verdi Luigi", recipient_tax_code: "VRDLGU70A01G113X", qualification: "in qualità di erede di Rossi Mario" };
    items = [
      { ...NOTICE, ...holder, review: { ...REVIEW, recipient_pec: "erede@example.test" } },
      { ...NOTICE, ...holder, id: "n2", name: "Senza revisione", review: undefined },
    ];
    render(panel());
    expect(await screen.findAllByText("Intestato a Verdi Luigi, in qualità di erede di Rossi Mario")).toHaveLength(2);
    const dialog = await open();
    expect(within(dialog).getByText("CF VRDLGU70A01G113X · PEC in Utenze: erede@example.test")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Successivo" }));
    expect(within(screen.getByRole("dialog")).getByText("CF VRDLGU70A01G113X · PEC in Utenze: nessuna")).toBeInTheDocument();
  });
});
