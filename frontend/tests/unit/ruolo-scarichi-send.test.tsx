import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NoticeZip } from "@/components/ruolo/scarichi/notice-zip";
import { pecStatus } from "@/components/ruolo/scarichi/pec-status";
import { sendGroup } from "@/components/ruolo/scarichi/send-summary";
import { SendStep } from "@/components/ruolo/scarichi/wizard-send";
import type { DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), readScarichiPdf: vi.fn(), previewScarichi: vi.fn(), downloadScarichi: vi.fn() }));
const comm = vi.hoisted(() => ({ communications: vi.fn(), uploadAttachment: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);
vi.mock("@/lib/communications-api", () => comm);
vi.mock("@/components/communications/pdf-viewer", () => ({
  CommunicationPdfViewer: ({ part, onRendered }: { part: { filename: string }; onRendered: (ok: boolean) => void }) => {
    useEffect(() => onRendered(true), [onRendered]);
    return <p>{part.filename}</p>;
  },
}));

const REVIEW = { category: "privato" as const, subject_id: null, pec: "a@pec.example.org", utenze_pec: null, utenze_email: null, address: null, checks: [] };
const notice = (id: string, name: string, extra: Partial<ScarichiNotice> = {}): ScarichiNotice => ({
  id, name, notice_number: `2024-${id}`, register_document_id: null, tax_code: `CF-${id}`, total: "10", status: "final", sha256: "x",
  protocol_reference: "P1", cancel_reason: null, positions: [{ year: 2024, amount: "10" }], review: REVIEW, ...extra,
});
const dispatch = (id: string, extra: Partial<DispatchRow> = {}): DispatchRow => ({ notice_id: id, message: null, poste: null, blocker: null, ...extra });
const message = (id: string, extra = {}) => ({
  id: `m-${id}`, source_entity_id: id, channel: "pec", account_id: "a", sender: "tributi@pec.example.org", recipient: `${id}@pec.example.org`, subject: "Avviso", body: "Spett.le",
  state: "draft", version: 1, notice_number: `2024-${id}`, attachments: [{ id: `p-${id}`, filename: "avviso.pdf" }, { id: `q-${id}`, filename: "planimetria.pdf" }], ...extra,
});
const ACCESS = { token: "t", canManage: true, canApprove: true };

let overview: { message_saved: boolean; items: DispatchRow[] };
let items: ScarichiNotice[];

beforeEach(() => {
  items = [notice("b", "Bianchi"), notice("a", "Abate"), notice("d", "Bozza", { status: "draft" })];
  overview = { message_saved: true, items: [dispatch("a"), dispatch("b")] };
  api.readScarichi.mockImplementation(async () => overview);
  api.sendScarichi.mockImplementation(async (_token: string, method: string, path: string) => (method === "POST" ? message(path.split("/")[2]) : {}));
  comm.communications.mockImplementation(async (_token: string, path: string) => {
    const id = path.split("/")[2].replace("m-", "");
    return path.endsWith("/approve") ? message(id, { state: "approved" }) : message(id);
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function show(access = ACCESS) {
  const onChange = vi.fn();
  const onPrepare = vi.fn();
  const onDrafts = vi.fn();
  const step = (revision: number) => <SendStep access={access} notices={items} revision={revision} onChange={onChange} onPrepare={onPrepare} onDrafts={onDrafts} />;
  const view = render(step(0));
  const refresh = () => view.rerender(step(1));
  return { onChange, onPrepare, onDrafts, refresh };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const openFirst = async () => fireEvent.click((await screen.findAllByRole("button", { name: "Scrivi PEC" }))[0]);
const dialog = (name: string) => screen.findByRole("dialog", { name: `Scrivi PEC ${name}` });

describe("stato dell'invio", () => {
  it.each([
    [undefined, {}, "Stato non disponibile", false],
    [dispatch("a"), {}, "Pronto", true],
    [dispatch("a"), { protocol_reference: null }, "Manca il protocollo", true],
    [dispatch("a", { message: { id: "m", state: "ready" } }), {}, "PEC scritta, da inviare", true],
    [dispatch("a", { message: { id: "m", state: "failed" } }), {}, "Invio non riuscito", true],
    [dispatch("a", { message: { id: "m", state: "delivered" } }), {}, "PEC consegnata", false],
    [dispatch("a", { message: { id: "m", state: "altro" } }), {}, "altro", false],
    [dispatch("a", { message: { id: "m", state: "not_delivered" } }), {}, "PEC non consegnata", false],
    [dispatch("a", { message: { id: "m", state: "not_delivered" }, rewritable: true }), {}, "PEC non consegnata", true],
    [dispatch("a", { poste: "sent" }), {}, "Raccomandata inviata", false],
    [dispatch("a", { poste: "draft_created" }), {}, "Raccomandata in preparazione", false],
    [dispatch("a", { blocker: "diverse" }), {}, "PEC da decidere", false],
    [dispatch("a", { blocker: "manca" }), { review: { ...REVIEW, pec: null } }, "Da raccomandata", false],
    [dispatch("a"), { replaced_at: "2026-12-15T10:00:00Z" }, "Sostituito dalle copie", false],
  ])("%#: riconosce il caso", (row, extra, label, writable) => {
    expect(pecStatus(notice("a", "Abate", extra), row as DispatchRow | undefined)).toMatchObject({ label, writable });
  });
});

describe("Invio", () => {
  it("lists the final notices and sends one PEC after a confirmation", async () => {
    const { onChange } = show();
    expect(await screen.findByText("2 avvisi")).toBeInTheDocument();
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Abate");
    expect(api.sendScarichi).not.toHaveBeenCalled();
    await openFirst();
    const box = await dialog("Abate");
    expect(await within(box).findByText("a@pec.example.org")).toBeInTheDocument();
    expect(within(box).getByText("planimetria.pdf")).toBeInTheDocument();
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/a/pec", { channel: "pec" });
    click("Invia PEC");
    expect(screen.getByRole("group", { name: "Conferma invio" })).toHaveTextContent("1 allegati");
    click("No, torna al testo");
    click("Invia PEC");
    expect(comm.communications).not.toHaveBeenCalled();
    onChange.mockClear();
    click("Sì, invia la PEC");
    expect(await within(box).findByText(/Puoi passare all'avviso successivo/)).toBeInTheDocument();
    expect(comm.communications.mock.calls.map((call) => call[1])).toEqual(["/messages/m-a/approve", "/messages/m-a/dispatch"]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    click("Avviso successivo");
    expect(await dialog("Bianchi")).toBeInTheDocument();
    expect(await screen.findByText("b@pec.example.org")).toBeInTheDocument();
    click("Chiudi");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers the test PEC to approvers, without the originals replaced by copies", async () => {
    items = [notice("a", "Abate"), notice("b", "Bianchi", { replaced_at: "2026-12-15T10:00:00Z" })];
    show();
    await screen.findByText("1 avviso");
    expect(screen.queryByLabelText("Avviso da provare")).toBeNull();
    click("PEC di prova a un collega");
    const choice = screen.getByLabelText("Avviso da provare");
    expect(within(choice).getAllByRole("option").map((option) => option.textContent)).toEqual(["Scegli un avviso", "Abate · 2024-a"]);
    cleanup();
    show({ ...ACCESS, canApprove: false });
    await screen.findByText("1 avviso");
    expect(screen.queryByRole("button", { name: "PEC di prova a un collega" })).toBeNull();
  });

  it("does not approve twice when only the dispatch failed", async () => {
    show();
    await openFirst();
    await screen.findByText("a@pec.example.org");
    comm.communications.mockResolvedValueOnce(message("a", { state: "approved" })).mockRejectedValueOnce(new Error("Coda ferma"));
    click("Invia PEC");
    click("Sì, invia la PEC");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coda ferma");
    click("Sì, invia la PEC");
    await screen.findByText(/Puoi passare/);
    expect(comm.communications.mock.calls.map((call) => call[1].split("/")[3])).toEqual(["approve", "dispatch", "dispatch"]);
  });

  it("changes the text for one payer only and never loses it by mistake", async () => {
    show();
    await openFirst();
    const box = await dialog("Abate");
    fireEvent.change(await within(box).findByLabelText("Oggetto"), { target: { value: "Oggetto nuovo" } });
    fireEvent.change(within(box).getByLabelText("Testo"), { target: { value: "Testo nuovo" } });
    expect(within(box).getByRole("button", { name: "Invia PEC" })).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("alert")).toHaveTextContent("Testo non salvato");
    comm.communications.mockResolvedValueOnce(message("a", { version: 2, subject: "Oggetto nuovo", body: "Testo nuovo" }));
    click("Salva le modifiche");
    await waitFor(() => expect(screen.getByRole("button", { name: "Invia PEC" })).toBeEnabled());
    expect(comm.communications).toHaveBeenCalledWith("t", "/messages/m-a", expect.objectContaining({ subject: "Oggetto nuovo", expected_version: 1 }), "PATCH");
    fireEvent.change(within(box).getByLabelText("Oggetto"), { target: { value: "Altro" } });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for the protocol first", async () => {
    items = [notice("a", "Abate", { protocol_reference: null })];
    const { onChange, refresh } = show();
    await openFirst();
    const box = await dialog("Abate");
    expect(box).toHaveTextContent("senza protocollo");
    expect(within(box).getByRole("button", { name: "Avviso successivo" })).toBeDisabled();
    expect(api.sendScarichi).not.toHaveBeenCalled();
    fireEvent.change(within(box).getByLabelText("Protocollo (numero e data)"), { target: { value: " 123 del 2026 " } });
    api.sendScarichi.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Manca il messaggio PEC"));
    fireEvent.submit(within(box).getByRole("form", { name: "Protocollo" }));
    expect(await within(box).findByRole("alert")).toHaveTextContent("Manca il messaggio PEC");
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "PUT", "/notices/a/protocol", { reference: "123 del 2026" });
    expect(onChange).toHaveBeenCalled();
    items = [notice("a", "Abate", { protocol_reference: "123 del 2026" })];
    refresh();
    click("Scrivi la PEC");
    expect(await within(box).findByText("a@pec.example.org")).toBeInTheDocument();
  });

  it("reopens a written PEC and can start again from the common message", async () => {
    overview.items = [dispatch("a", { message: { id: "m-a", state: "draft" } }), dispatch("b", { message: { id: "m-b", state: "failed" } })];
    show();
    await openFirst();
    await screen.findByText("a@pec.example.org");
    expect(comm.communications).toHaveBeenCalledWith("t", "/messages/m-a");
    expect(api.sendScarichi).not.toHaveBeenCalled();
    click("Riparti dal messaggio comune");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/a/pec", { channel: "pec" }));
    expect(comm.communications).toHaveBeenCalledWith("t", "/messages/m-a/cancel", { expected_version: 1 }, "POST");
    await screen.findByText("a@pec.example.org");
    click("Avviso successivo");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/b/pec", { channel: "pec" }));
  });

  it("writes again a PEC that came back, once the address is corrected", async () => {
    overview.items = [dispatch("a", { message: { id: "m-old", state: "not_delivered" }, rewritable: true })];
    items = [notice("a", "Abate")];
    show();
    expect(await screen.findByText(/L'indirizzo è stato corretto/)).toBeInTheDocument();
    await openFirst();
    expect(await screen.findByText("a@pec.example.org")).toBeInTheDocument();
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/a/pec", { channel: "pec" });
    expect(comm.communications).not.toHaveBeenCalled();
  });

  it("never shows under a notice the message of another one", async () => {
    api.sendScarichi.mockResolvedValue(message("b"));
    show();
    await openFirst();
    const box = await dialog("Abate");
    await waitFor(() => expect(within(box).getByRole("button", { name: "Scrivi la PEC" })).toBeInTheDocument());
    expect(screen.queryByText("b@pec.example.org")).not.toBeInTheDocument();
  });

  it("only reads without the approval permission, the common message or the state", async () => {
    overview = { message_saved: false, items: [dispatch("a", { message: { id: "m-a", state: "delivered" } }), dispatch("b", { blocker: "PEC da decidere" })] };
    const { onPrepare, onDrafts, onChange } = show();
    expect(await screen.findByText(/Manca il messaggio PEC/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inviati: 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Da verificare: 1" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ricevute" })).toHaveAttribute("href", "/ruolo/scarichi/comunicazioni/m-a");
    expect(screen.queryByRole("button", { name: "Scrivi PEC" })).not.toBeInTheDocument();
    click("Prepara altri avvisi"); click("Controlla e conferma"); click("Aggiorna lo stato");
    expect(onPrepare).toHaveBeenCalled();
    expect(onDrafts).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalled();
    cleanup();
    overview = { message_saved: true, items: [dispatch("a")] };
    show({ ...ACCESS, canApprove: false });
    expect(await screen.findByText(/serve il permesso di approvazione/)).toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Scrivi PEC" })).not.toBeInTheDocument();
    cleanup();
    api.readScarichi.mockRejectedValue(new Error("Servizio fermo"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Servizio fermo");
  });
});

describe("a che punto è l'invio", () => {
  const texts = () => screen.getAllByRole("row").slice(1).map((row) => row.textContent);

  it.each([
    [undefined, {}, "check"],
    [dispatch("a"), {}, "todo"],
    [dispatch("a", { message: { id: "m", state: "failed" } }), {}, "todo"],
    [dispatch("a", { message: { id: "m", state: "delivered" } }), {}, "sent"],
    [dispatch("a", { poste: "sent" }), {}, "sent"],
    [dispatch("a", { message: { id: "m", state: "not_delivered" } }), {}, "check"],
    [dispatch("a", { message: { id: "m", state: "not_delivered" }, rewritable: true }), {}, "todo"],
    [dispatch("a", { message: { id: "m", state: "uncertain" } }), {}, "check"],
    [dispatch("a", { poste: "draft_created" }), {}, "post"],
    [dispatch("a", { blocker: "manca" }), { review: { ...REVIEW, pec: null } }, "post"],
    [dispatch("a", { blocker: "manca" }), { review: undefined }, "post"],
    [dispatch("a", { blocker: "diverse" }), {}, "check"],
    [dispatch("a", { blocker: "sostituito" }), { replaced_at: "2026-12-15T10:00:00Z" }, "replaced"],
  ])("%#: mette l'avviso in un solo gruppo", (row, extra, group) => {
    expect(sendGroup(notice("a", "Abate", extra as Partial<ScarichiNotice>), row as DispatchRow | undefined)).toBe(group);
  });

  it("counts the notices in force and keeps one group until it is empty", async () => {
    items = [notice("a", "Abate"), notice("b", "Bianchi"), notice("c", "Carta", { review: { ...REVIEW, pec: null } }), notice("e", "Vecchio", { replaced_at: "2026-12-15T10:00:00Z" })];
    overview.items = [dispatch("a"), dispatch("b", { message: { id: "m-b", state: "delivered" } }), dispatch("c", { blocker: "Senza PEC" }), dispatch("e", { blocker: "Sostituito" })];
    const { refresh } = show();
    const bar = within(await screen.findByRole("group", { name: "A che punto è l'invio" }));
    expect(bar.getAllByRole("button").map((button) => button.textContent)).toEqual(["Da inviare con PEC: 1", "Da raccomandata: 1", "Inviati: 1", "Sostituiti dalle copie: 1"]);
    expect(bar.getByText("3 avvisi")).toBeInTheDocument();
    expect(texts()).toHaveLength(4);
    click("Da raccomandata: 1");
    expect(texts()).toEqual([expect.stringContaining("Carta")]);
    click("Da raccomandata: 1");
    expect(texts()).toHaveLength(4);
    click("Da inviare con PEC: 1"); click("Vedi tutti");
    expect(texts()).toHaveLength(4);
    click("Da inviare con PEC: 1");
    expect(texts()).toEqual([expect.stringContaining("Abate")]);
    overview = { ...overview, items: overview.items.map((row) => (row.notice_id === "a" ? dispatch("a", { message: { id: "m-a", state: "queued" } }) : row)) };
    refresh();
    await screen.findByRole("button", { name: "Inviati: 2" });
    expect(texts()).toHaveLength(4);
  });

  it("keeps the PEC being written when the list cannot be read again", async () => {
    const { refresh } = show();
    await openFirst();
    const box = await dialog("Abate");
    fireEvent.change(await within(box).findByLabelText("Testo"), { target: { value: "Testo non salvato" } });
    api.readScarichi.mockRejectedValue(new Error("Servizio fermo"));
    refresh();
    expect(await screen.findByText("Servizio fermo")).toBeInTheDocument();
    expect(within(box).getByLabelText("Testo")).toHaveValue("Testo non salvato");
  });
});

describe("messaggio PEC comune", () => {
  it("is changed from the sending without losing the text by mistake", async () => {
    const common = { subject: "Oggetto comune", body: "Testo comune", saved: true };
    api.readScarichi.mockImplementation(async (_token: string, path: string) => (path === "/pec/message" ? common : overview));
    const { onChange } = show();
    click("Messaggio PEC");
    const panel = within(screen.getByRole("region", { name: "Messaggio PEC" }));
    fireEvent.change(await panel.findByLabelText("Oggetto"), { target: { value: "Nuovo" } });
    expect(screen.getByRole("button", { name: "Prepara altri avvisi" })).toBeDisabled();
    click("Chiudi senza salvare");
    expect(screen.queryByRole("region", { name: "Messaggio PEC" })).toBeNull();
    expect(screen.getByRole("button", { name: "Prepara altri avvisi" })).toBeEnabled();
    expect(onChange).not.toHaveBeenCalled();
    click("Messaggio PEC");
    const again = within(screen.getByRole("region", { name: "Messaggio PEC" }));
    expect(await again.findByLabelText("Oggetto")).toHaveValue("Oggetto comune");
    fireEvent.change(again.getByLabelText("Oggetto"), { target: { value: "Nuovo" } });
    api.sendScarichi.mockResolvedValueOnce({ ...common, subject: "Nuovo" });
    click("Salva il messaggio PEC");
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "PUT", "/pec/message", { subject: "Nuovo", body: "Testo comune" });
    click("Chiudi il messaggio");
    expect(screen.queryByRole("region", { name: "Messaggio PEC" })).toBeNull();
  });
});

describe("conferma dell'invio", () => {
  it.each([
    [{ packaging: "pdf_zip_v1" }, "l'archivio ZIP con 1 allegati"],
    [{ packaging: "pdf_zip_v1", attachments: [{ id: "p-a", filename: "avviso.pdf" }] }, "nessun altro allegato"],
  ])("%#: names what travels with the notice", async (extra, text) => {
    api.sendScarichi.mockImplementation(async (_token: string, method: string, path: string) => (method === "POST" ? message(path.split("/")[2], extra) : {}));
    show();
    await openFirst();
    await dialog("Abate");
    await waitFor(() => expect(screen.getByRole("button", { name: "Invia PEC" })).toBeEnabled());
    click("Invia PEC");
    expect(screen.getByRole("group", { name: "Conferma invio" })).toHaveTextContent(`e ${text} parte subito`);
  });
});

describe("ZIP degli avvisi", () => {
  it("downloads one notice with its files, showing the wait and the error", async () => {
    let finish: () => void = () => {};
    api.downloadScarichi.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    show();
    await screen.findByText("2 avvisi");
    const first = within(screen.getAllByRole("row")[1]);
    fireEvent.click(first.getByRole("button", { name: "Scarica ZIP" }));
    expect(api.downloadScarichi).toHaveBeenCalledWith("t", "/notices/a/documents.zip", "avviso_2024_a_CF_a_Abate.zip", undefined);
    expect(first.getByRole("button", { name: "Preparazione dello ZIP..." })).toBeDisabled();
    await act(async () => finish());
    expect(first.getByRole("button", { name: "Scarica ZIP" })).toBeEnabled();
    api.downloadScarichi.mockRejectedValueOnce(new Error("Avviso annullato: nessun documento da scaricare"));
    fireEvent.click(first.getByRole("button", { name: "Scarica ZIP" }));
    expect(await first.findByRole("alert")).toHaveTextContent("Avviso annullato");
  });

  it("downloads every final notice of the list in one ZIP", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 4, 9, 0));
    api.downloadScarichi.mockResolvedValue(undefined);
    show();
    await screen.findByText("2 avvisi");
    click("Scarica tutti gli avvisi");
    expect(api.downloadScarichi).toHaveBeenCalledWith("t", "/notices/documents.zip", "avvisi_scarichi_20261204.zip", ["a", "b"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Scarica tutti gli avvisi" })).toBeEnabled());
    vi.useRealTimers();
  });

  it("offers no archive without final notices and keeps a nameless draft as BOZZA", async () => {
    items = [notice("d", "Bozza", { status: "draft" })];
    show();
    await screen.findByText("0 avvisi");
    expect(screen.queryByRole("button", { name: "Scarica tutti gli avvisi" })).not.toBeInTheDocument();
    cleanup();
    api.downloadScarichi.mockResolvedValue(undefined);
    render(<NoticeZip token="t" notice={notice("d", "Bozza", { status: "draft", notice_number: null })} />);
    click("Scarica ZIP");
    expect(api.downloadScarichi).toHaveBeenCalledWith("t", "/notices/d/documents.zip", "avviso_BOZZA_CF_d_Bozza.zip", undefined);
    await waitFor(() => expect(screen.getByRole("button", { name: "Scarica ZIP" })).toBeEnabled());
  });
});
