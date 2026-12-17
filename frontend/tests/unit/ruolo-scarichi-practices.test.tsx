import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byUrgency, countByYear, practiceOf } from "@/components/ruolo/scarichi/practice";
import { Practices } from "@/components/ruolo/scarichi/practices";
import type { DispatchRow, ExtraDispatch, ScarichiNotice } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), readScarichiPdf: vi.fn(), previewScarichi: vi.fn(), downloadScarichi: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);

// Invented data only: codes, names and addresses do not belong to anybody.
const REVIEW = { category: "privato" as const, subject_id: null, pec: "a@pec.example.org" as string | null, utenze_pec: null, utenze_email: null, address: null, checks: [] };
const notice = (id: string, name: string, extra: Partial<ScarichiNotice> = {}): ScarichiNotice => ({
  id, name, notice_number: `2024-${id}`, register_document_id: null, tax_code: `CF-${id}`, total: "10", status: "final", sha256: "x",
  protocol_reference: "P1", cancel_reason: null, positions: [{ year: 2024, amount: "10" }], review: REVIEW, ...extra,
});
const row = (id: string, extra: Partial<DispatchRow> = {}): DispatchRow => ({ notice_id: id, message: null, poste: null, blocker: null, ...extra });
const pec = (state: string, extra = {}) => ({ message: { id: "m", state, ...extra } });
const other = (state: string | null): ExtraDispatch => ({ id: "e", address: "x@pec.example.org", label: "Curatore", message: state ? { id: "me", state } : null });
const NO_PEC = { review: { ...REVIEW, pec: null } };
const REPLACED = "2026-12-15T10:00:00Z";

describe("dove sta una pratica e che cosa manca", () => {
  it.each([
    ["draft", { status: "draft" }, undefined, "todo", "confirm", "Bozza da confermare"],
    ["cancelled", { status: "cancelled", cancel_reason: "rifatto" }, undefined, "archive", "out", "Annullato"],
    ["cancelled without a reason", { status: "cancelled" }, undefined, "archive", "out", "Annullato"],
    ["replaced by its copies", { replaced_at: REPLACED }, undefined, "archive", "out", "Sostituito dalle copie"],
    ["unknown sending", {}, undefined, "todo", "check", "Stato non disponibile"],
    ["no protocol", { protocol_reference: null }, row("a"), "todo", "protocol", "Manca il protocollo"],
    ["no protocol and no PEC", { protocol_reference: null, ...NO_PEC }, row("a", { blocker: "manca" }), "todo", "protocol", "Da raccomandata"],
    ["ready", {}, row("a"), "todo", "write", "Pronto"],
    ["failed", {}, row("a", pec("failed")), "todo", "write", "Invio non riuscito"],
    ["corrected address", {}, row("a", { ...pec("not_delivered"), rewritable: true }), "todo", "write", "PEC non consegnata"],
    ["came back", {}, row("a", pec("not_delivered")), "todo", "fix", "PEC non consegnata"],
    ["two addresses", {}, row("a", { blocker: "diverse" }), "todo", "fix", "PEC da decidere"],
    ["no PEC", NO_PEC, row("a", { blocker: "manca" }), "todo", "post", "Da raccomandata"],
    ["copy of an heir without a PEC, though the taxpayer has one", { recipient_name: "Erede", review: { ...REVIEW, recipient_pec: null } }, row("a", { blocker: "manca" }), "todo", "post", "Da raccomandata"],
    ["copy of an heir with a PEC, though the taxpayer has none", { recipient_name: "Erede", review: { ...REVIEW, pec: null, recipient_pec: "erede@pec.example.org" } }, row("a", { blocker: "diverse" }), "todo", "fix", "PEC da decidere"],
    ["no review", { review: undefined }, row("a", { blocker: "manca" }), "todo", "post", "Da raccomandata"],
    ["letter in preparation", NO_PEC, row("a", { poste: "draft_created" }), "todo", "lot", "Raccomandata in preparazione"],
    ["letter after a refused PEC", {}, row("a", { ...pec("not_delivered"), poste: "draft_created" }), "todo", "lot", "Raccomandata in preparazione"],
    ["uncertain", {}, row("a", pec("uncertain")), "todo", "check", "Esito da verificare"],
    ["additional PEC to write", {}, row("a", { ...pec("delivered"), extras: [other(null)] }), "todo", "extra", "Manca un'altra PEC"],
    ["additional PEC lost", {}, row("a", { ...pec("delivered"), extras: [other("not_delivered")] }), "todo", "check", "Altra PEC da verificare"],
    ["queued", {}, row("a", { ...pec("queued"), extras: [other("queued")] }), "sent", "waiting", "PEC in coda"],
    ["accepted", {}, row("a", pec("accepted")), "sent", "waiting", "PEC accettata, in attesa di consegna"],
    ["delivered", {}, row("a", { ...pec("delivered"), extras: [other("delivered")] }), "sent", "delivered", "PEC consegnata"],
    ["additional PECs on their way", {}, row("a", { ...pec("delivered"), extras: [other("sending")] }), "sent", "delivered", "PEC consegnata"],
    ["additional PEC to write after a letter", NO_PEC, row("a", { poste: "sent", extras: [other(null)] }), "todo", "extra", "Manca un'altra PEC"],
    ["letter sent", NO_PEC, row("a", { poste: "sent" }), "sent", "mailed", "Raccomandata inviata"],
    ["letter sent after a refused PEC", {}, row("a", { ...pec("not_delivered"), poste: "sent" }), "sent", "mailed", "Raccomandata inviata"],
  ])("%s", (_case, extra, dispatch, place, group, label) => {
    expect(practiceOf(notice("a", "Abate", extra as Partial<ScarichiNotice>), dispatch as DispatchRow | undefined)).toMatchObject({ place, group, status: { label } });
  });

  it("puts the problems first and counts the practices of each year", () => {
    const items = [
      practiceOf(notice("b", "Bianchi"), row("b")), practiceOf(notice("z", "Zeta"), row("z", pec("not_delivered"))),
      practiceOf(notice("a", "Abate", { positions: [{ year: 2023, amount: "1" }, { year: 2024, amount: "1" }] }), row("a", pec("delivered"))),
      practiceOf(notice("c", "Carta", { status: "cancelled" }), undefined),
    ];
    expect([...items].sort(byUrgency).map((item) => item.notice.name)).toEqual(["Zeta", "Abate", "Bianchi", "Carta"]);
    expect([...countByYear(items)]).toEqual([[2024, { todo: 2, sent: 1 }], [2023, { todo: 0, sent: 1 }]]);
  });
});

const comm = vi.hoisted(() => ({ communications: vi.fn(), receiptBlob: vi.fn() }));
vi.mock("@/lib/communications-api", () => comm);
vi.mock("@/lib/ruolo-poste-dispatch-api", () => ({ listPosteAccounts: vi.fn().mockResolvedValue([]), bindPosteAccount: vi.fn() }));

let items: ScarichiNotice[];
let pecs: { id: string; channel: string; state: string; outcome: string; recipient: string }[];
let rows: DispatchRow[];
const ACCESS = { token: "t", canManage: true, canApprove: true };
const nav = { prepare: vi.fn(), drafts: vi.fn(), data: vi.fn(), fix: vi.fn() };

beforeEach(() => {
  pecs = [];
  items = [notice("b", "Bianchi"), notice("a", "Società Àgricola"), notice("s", "Sarda", { positions: [{ year: 2023, amount: "4" }] }), notice("x", "Vecchio", { status: "cancelled", cancel_reason: "rifatto", protocol_reference: null })];
  rows = [row("b"), row("a", { blocker: "Senza PEC" }), row("s", pec("delivered", { recipient: "sarda@pec.example.org", sent_at: "2026-12-16T10:30:00+01:00", unverified: true }))];
  items[1].review = NO_PEC.review;
  api.readScarichi.mockImplementation(async (_token: string, path: string) => (path === "/notices" ? { items } : path === "/dispatch" ? { message_saved: true, items: rows } : { notification_state: null, pec: { recipient: null, blocker: null }, channels: { pec: pecs, email: [], poste: [] } }));
  comm.communications.mockResolvedValue({ receipts: [], pending: [{ id: "r1", kind: "delivered", created_at: "2026-12-16T15:13:00Z" }] });
  api.sendScarichi.mockResolvedValue({});
  api.downloadScarichi.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function show(access = ACCESS) {
  const onChange = vi.fn();
  const page = (revision: number) => <Practices access={access} revision={revision} onChange={onChange} nav={nav} />;
  const view = render(page(0));
  await screen.findByRole("tab", { name: /Da inviare/ });
  return { onChange, refresh: async () => act(async () => view.rerender(page(1))) };
}
const tab = (name: RegExp) => screen.getByRole("tab", { name });
const names = () => screen.queryAllByTitle("Apri l'anteprima dell'avviso").map((button) => button.textContent);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const more = (name: string) => { click(`Altro: ${name}`); return within(screen.getByRole("region", { name: `Altro su ${name}` })); };
const reason = (label: string, prompt: string, value: string) => {
  click(label);
  fireEvent.change(screen.getByLabelText(`${prompt}: ${label}`), { target: { value } });
  click(`Conferma ${label.toLowerCase()}`);
};
const ready = (name: string) => waitFor(() => expect(screen.getByRole("button", { name })).toBeEnabled());

describe("le pratiche", () => {
  it("keeps apart those to send, those sent and those out of the way", async () => {
    await show();
    expect(screen.getAllByRole("tab").map((item) => item.textContent)).toEqual(["Da inviare 2", "Inviate 1", "Annullate e sostituite 1"]);
    expect(names()).toEqual(["Bianchi", "Società Àgricola"]);
    expect(screen.getByRole("button", { name: "Scrivi PEC" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepara raccomandata" })).toBeInTheDocument();
    fireEvent.click(tab(/Inviate/));
    expect(names()).toEqual(["Sarda"]);
    const line = screen.getAllByRole("row")[1];
    for (const text of ["sarda@pec.example.org", "16/12/26, 10:30", "PEC consegnata"]) expect(line).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "Ricevute" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scrivi PEC" })).toBeNull();
    // What has left can no longer be cancelled.
    const sent = more("Sarda");
    expect(sent.getByRole("button", { name: "Cambia protocollo" })).toBeInTheDocument();
    expect(sent.queryByRole("button", { name: "Annulla avviso" })).toBeNull();
    fireEvent.click(tab(/Annullate/));
    expect(names()).toEqual(["Vecchio"]);
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("—Annullatorifatto");
    expect(more("Vecchio").queryByRole("button", { name: /Scarica pratica|Annulla avviso|Cambia/ })).toBeNull();
  });

  it("moves a practice among the sent ones when its PEC leaves, and back when it is refused", async () => {
    const { refresh } = await show();
    rows = [row("b", pec("queued")), ...rows.slice(1)];
    await refresh();
    expect(tab(/Da inviare/)).toHaveTextContent("1");
    expect(names()).toEqual(["Società Àgricola"]);
    cleanup();
    rows = [row("b", pec("not_delivered")), ...rows.slice(1)];
    await show();
    expect(names()).toEqual(["Bianchi", "Società Àgricola"]);
    click("Correggi indirizzo");
    expect(nav.fix).toHaveBeenCalledWith(2024);
  });

  it("opens on the sent ones when nothing is left, and says where to start when there are none", async () => {
    items = [items[2]];
    await show();
    expect(tab(/Inviate/)).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: /Annullate/ })).toBeNull();
    fireEvent.click(tab(/Da inviare/));
    expect(screen.getByText(/Niente da inviare/)).toBeInTheDocument();
    click("Vedi le inviate (1)");
    expect(names()).toEqual(["Sarda"]);
    cleanup();
    items = [];
    await show();
    expect(screen.getByText(/comincia da «Prepara nuovi avvisi»/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Scarica ZIP solo PDF (0)" })).toBeDisabled();
  });

  it("searches by words and year in every list and tells where the result is", async () => {
    await show();
    const search = screen.getByRole("searchbox", { name: "Cerca avviso" });
    fireEvent.change(search, { target: { value: "societa agricola" } });
    expect(names()).toEqual(["Società Àgricola"]);
    expect(screen.getByText("1 di 4 avvisi")).toBeInTheDocument();
    for (const value of ["cf-b", "2024-b", "bian p1"]) {
      fireEvent.change(search, { target: { value } });
      expect(names()).toEqual(["Bianchi"]);
    }
    // Nothing chosen yet: the list follows the result.
    fireEvent.change(search, { target: { value: "sarda" } });
    expect(names()).toEqual(["Sarda"]);
    fireEvent.change(search, { target: { value: "bianchi" } });
    fireEvent.click(tab(/Inviate/));
    expect(screen.getByText("Nessuna pratica qui.")).toBeInTheDocument();
    click("Vedi quelle da inviare (1)");
    expect(names()).toEqual(["Bianchi"]);
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: "2023" } });
    expect(names()).toEqual([]);
    expect(tab(/Inviate/)).toHaveTextContent("1");
    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: "" } });
    expect(names()).toHaveLength(2);
  });

  it("keeps one kind of practice until it is empty", async () => {
    const { refresh } = await show();
    const filter = within(screen.getByRole("group", { name: "Che cosa manca" }));
    expect(filter.getAllByRole("button").map((button) => button.textContent)).toEqual(["PEC da scrivere: 1", "Da raccomandata: 1"]);
    click("Da raccomandata: 1");
    expect(names()).toEqual(["Società Àgricola"]);
    click("Da raccomandata: 1");
    expect(names()).toHaveLength(2);
    click("PEC da scrivere: 1"); click("Vedi tutte");
    expect(names()).toHaveLength(2);
    click("PEC da scrivere: 1");
    expect(names()).toEqual(["Bianchi"]);
    rows = [row("b", pec("sending")), ...rows.slice(1)];
    await refresh();
    expect(names()).toEqual(["Società Àgricola"]);
    expect(screen.queryByRole("group", { name: "Che cosa manca" })).toBeNull();
  });

  it("gives the protocol, confirms, corrects and cancels", async () => {
    items = [notice("d", "Bozza", { status: "draft", notice_number: null, protocol_reference: null }), notice("p", "Protocollanda", { protocol_reference: null }), notice("b", "Bianchi")];
    rows = [row("p"), row("b")];
    const { onChange } = await show();
    click("Controlla e conferma");
    expect(nav.drafts).toHaveBeenCalled();
    reason("Registra protocollo", "Numero e data", "2/2026");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "PUT", "/notices/p/protocol", { reference: "2/2026" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const draft = more("Bozza");
    expect(draft.queryByRole("button", { name: /protocollo|raccomandata/ })).toBeNull();
    reason("Rendi definitivo", "Motivazione", "controllata");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/d/finalize", { reason: "controllata" }));
    await ready("Annulla avviso");
    reason("Annulla avviso", "Motivazione", "errore");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/d/cancel", { reason: "errore" }));
    click("Altro: Bozza");
    const final = more("Bianchi");
    await ready("Cambia protocollo");
    reason("Cambia protocollo", "Numero e data", "3/2026");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "PUT", "/notices/b/protocol", { reference: "3/2026" }));
    await ready("PDF");
    fireEvent.click(final.getByRole("button", { name: "PDF" }));
    await waitFor(() => expect(api.downloadScarichi).toHaveBeenCalledWith("t", "/notices/b/pdf", expect.stringMatching(/Bianchi\.pdf$/)));
    // A registered letter is possible for who has a PEC too.
    await ready("Prepara raccomandata");
    click("Prepara raccomandata");
    expect(screen.getByRole("group", { name: "Raccomandate da preparare" })).toHaveTextContent("Bianchi");
    click("Togli dalle raccomandate");
    expect(screen.queryByRole("group", { name: "Raccomandate da preparare" })).toBeNull();
  });

  it("shows the registered letters with their number, and those to finish on Posta Online", async () => {
    items = [notice("a", "Abate", NO_PEC), notice("b", "Bianchi", NO_PEC), notice("c", "Carta", NO_PEC)];
    rows = [row("a", { poste: "sent", poste_sent_at: "2026-12-18T09:00:00+01:00", poste_tracking: "RR123" }), row("b", { poste: "draft_created" }), row("c", { poste: "sent" })];
    await show();
    expect(screen.getByRole("link", { name: "Apri Posta Online" })).toHaveAttribute("href", "/ruolo/tributi/solleciti/poste");
    fireEvent.click(tab(/Inviate/));
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Raccomandatan. RR12318/12/26, 09:00");
    expect(screen.getAllByRole("row")[2]).toHaveTextContent("RaccomandataRaccomandata inviata");
    expect(screen.queryByRole("button", { name: "Ricevute" })).toBeNull();
  });

  it("offers the missing additional PEC, or the receipts to who cannot write it", async () => {
    items = [notice("a", "Abate")];
    rows = [row("a", { ...pec("delivered"), extras: [other(null)] })];
    await show();
    expect(screen.getByText("Altre PEC: 0 di 1 consegnate · 1 da scrivere")).toBeInTheDocument();
    click("Scrivi PEC");
    expect(screen.getByRole("dialog", { name: "Scrivi PEC Abate" })).toBeInTheDocument();
    cleanup();
    await show({ ...ACCESS, canApprove: false });
    expect(screen.getByRole("button", { name: "Ricevute" })).toBeInTheDocument();
  });

  it("downloads and redraws from the tools", async () => {
    await show();
    click("Scarica ZIP solo PDF (3)");
    await waitFor(() => expect(api.downloadScarichi).toHaveBeenCalledWith("t", "/notices/archive", "avvisi_scarichi.zip", ["b", "s", "a"]));
    await ready("Aggiorna le bozze");
    click("Aggiorna le bozze");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/refresh-drafts", {}));
    cleanup();
    await show({ ...ACCESS, canManage: false });
    expect(screen.queryByRole("button", { name: "Aggiorna le bozze" })).toBeNull();
  });

  it("shows the receipts in a window over the list, with the page one click away", async () => {
    const line = (id: string, outcome: string, recipient: string) => ({ id, channel: "pec", state: "submitted", outcome, recipient });
    pecs = [line("old", "not_delivered", "vecchia@pec.example.org"), line("bin", "cancelled", "sarda@pec.example.org"), line("m", "delivered", "sarda@pec.example.org")];
    await show();
    fireEvent.click(tab(/Inviate/));
    click("Ricevute");
    const dialog = within(screen.getByRole("dialog", { name: "Ricevute Sarda" }));
    expect(dialog.getByRole("status")).toHaveTextContent("Caricamento delle ricevute");
    const sent = await dialog.findAllByRole("region");
    expect(sent.map((part) => part.getAttribute("aria-label"))).toEqual(["PEC a sarda@pec.example.org", "PEC a vecchia@pec.example.org"]);
    expect(await within(sent[0]).findByText("Avvenuta consegna · da verificare")).toBeInTheDocument();
    const link = within(sent[0]).getByRole("link", { name: "Apri la pagina della PEC" });
    expect(link).toHaveAttribute("href", "/ruolo/scarichi/comunicazioni/m");
    expect(link).toHaveAttribute("target", "_blank");
    const asked = comm.communications.mock.calls.length;
    fireEvent.click(dialog.getByRole("button", { name: "Aggiorna" }));
    await waitFor(() => expect(comm.communications.mock.calls.length).toBeGreaterThan(asked));
    fireEvent.click(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();
    // From «Altro» too, with the day each PEC left.
    const box = more("Sarda");
    expect(await box.findByText("16/12/26, 10:30")).toBeInTheDocument();
    pecs = [];
    fireEvent.click(box.getByRole("button", { name: "Vedi le ricevute" }));
    expect(await screen.findByText("Nessuna PEC ancora inviata per questo avviso.")).toBeInTheDocument();
    click("Chiudi");
    api.readScarichi.mockRejectedValue(new Error("Servizio fermo"));
    click("Ricevute");
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("Servizio fermo");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
