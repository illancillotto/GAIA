import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { extrasSummary, extrasToWrite, messageLabel } from "@/components/ruolo/scarichi/pec-status";
import { Practices } from "@/components/ruolo/scarichi/practices";
import type { DispatchRow, ExtraDispatch, ScarichiNotice } from "@/types/ruolo-scarichi";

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

const LIQUIDATORE = "liquidatore@pec.example.org";
const CURATORE = "curatore@pec.example.org";
const notice: ScarichiNotice = {
  id: "a", name: "Abate", notice_number: "2024-a", register_document_id: null, tax_code: "CF-a", total: "10", status: "final", sha256: "x",
  protocol_reference: "P1", cancel_reason: null, positions: [{ year: 2024, amount: "10" }],
};
const extra = (id: string, address: string, label: string, state: string | null = null): ExtraDispatch => ({ id, address, label, message: state ? { id: `m-${id}`, state } : null });
const message = (id: string, recipient: string, extraFields = {}) => ({
  id, source_entity_id: "a", channel: "pec", account_id: "acc", sender: "tributi@pec.example.org", recipient, subject: "Avviso a", body: "Spett.le Abate",
  state: "draft", version: 1, notice_number: "2024-a", attachments: [{ id: `p-${id}`, filename: "avviso.pdf" }], ...extraFields,
});
const additional = (id: string, recipient: string, fields = {}) => message(id, recipient, { purpose: "pec_additional", ...fields });

let row: DispatchRow;

beforeEach(() => {
  row = { notice_id: "a", message: null, poste: null, blocker: null, extras: [extra("e1", LIQUIDATORE, "Liquidatore"), extra("e2", CURATORE, "Curatore", "approved")] };
  api.readScarichi.mockImplementation(async (_token: string, path: string) => (path === "/notices" ? { items: [notice] } : path.endsWith("/delivery") ? { notification_state: null, pec: { recipient: null, blocker: null }, channels: { pec: [], email: [], poste: [] } } : { message_saved: true, items: [row] }));
  api.sendScarichi.mockImplementation(async (_token: string, _method: string, _path: string, body: { additional?: boolean; recipient?: string }) => (
    body.additional ? additional("m-e1", body.recipient ?? "") : message("m-a", "a@pec.example.org", { purpose: "pec_notice" })
  ));
  comm.communications.mockImplementation(async (_token: string, path: string) => {
    if (path === "/messages/m-e2") return additional("m-e2", CURATORE, { state: "approved" });
    return path.endsWith("/approve") ? additional("m-e1", LIQUIDATORE, { state: "approved" }) : additional("m-e1", LIQUIDATORE);
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const ACCESS = { token: "t", canManage: true, canApprove: true };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function open(button = "Scrivi PEC") {
  render(<Practices access={ACCESS} revision={0} onChange={vi.fn()} nav={{ prepare: vi.fn(), drafts: vi.fn(), data: vi.fn(), fix: vi.fn() }} />);
  if (button !== "Scrivi PEC") fireEvent.click(await screen.findByRole("button", { name: "Altro: Abate" }));
  fireEvent.click(await screen.findByRole("button", { name: button }));
  return screen.findByRole("dialog", { name: "Scrivi PEC Abate" });
}

describe("stato delle altre PEC", () => {
  it("counts delivered and still to write apart from the notice", () => {
    expect(extrasSummary(undefined)).toBeNull();
    expect(extrasSummary({ ...row, extras: [] })).toBeNull();
    const extras = [extra("1", "x@p.it", "A", "delivered"), extra("2", "y@p.it", "B", "failed"), extra("3", "z@p.it", "C")];
    expect(extrasToWrite({ ...row, extras })).toBe(2);
    expect(extrasSummary({ ...row, extras })).toBe("Altre PEC: 1 di 3 consegnate · 2 da scrivere");
    expect(extrasSummary({ ...row, extras: [extras[0]] })).toBe("Altre PEC: 1 di 1 consegnate");
    expect([messageLabel("ready"), messageLabel("delivered"), messageLabel("strano")]).toEqual(["PEC scritta, da inviare", "PEC consegnata", "strano"]);
  });
});

describe("Altre PEC", () => {
  it("writes the additional PEC with the text of the main one and names its role before sending", async () => {
    const box = await open();
    expect(screen.getByText("Altre PEC: 0 di 2 consegnate · 1 da scrivere")).toBeInTheDocument();
    await within(box).findByText("a@pec.example.org");
    const extras = within(box).getByRole("region", { name: "Altre PEC" });
    expect(extras).toHaveTextContent("Liquidatore: liquidatore@pec.example.org · da scrivere");
    expect(extras).toHaveTextContent("Curatore: curatore@pec.example.org · PEC scritta, da inviare");
    expect(within(extras).queryByRole("button", { name: "Torna alla PEC principale" })).toBeNull();
    click(`Scrivi PEC a ${LIQUIDATORE}`);
    await waitFor(() => expect(api.sendScarichi).toHaveBeenLastCalledWith("t", "POST", "/notices/a/pec", {
      channel: "pec", additional: true, recipient: LIQUIDATORE, subject: "Avviso a", body: "Spett.le Abate",
    }));
    expect(await within(box).findByText(LIQUIDATORE, { selector: "strong" })).toBeInTheDocument();
    expect(within(extras).queryByRole("button", { name: `Scrivi PEC a ${LIQUIDATORE}` })).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Invia PEC" })).toBeEnabled());
    click("Invia PEC");
    expect(screen.getByRole("group", { name: "Conferma invio" })).toHaveTextContent(`parte subito per ${LIQUIDATORE} (PEC aggiuntiva: Liquidatore).`);
    click("No, torna al testo");
    click("Riparti dal messaggio comune");
    await waitFor(() => expect(comm.communications).toHaveBeenCalledWith("t", "/messages/m-e1/cancel", { expected_version: 1 }, "POST"));
    await waitFor(() => expect(api.sendScarichi).toHaveBeenLastCalledWith("t", "POST", "/notices/a/pec", { channel: "pec", additional: true, recipient: LIQUIDATORE }));
    click(`Apri PEC a ${CURATORE}`);
    await waitFor(() => expect(comm.communications).toHaveBeenLastCalledWith("t", "/messages/m-e2"));
    click("Torna alla PEC principale");
    await waitFor(() => expect(api.sendScarichi).toHaveBeenLastCalledWith("t", "POST", "/notices/a/pec", { channel: "pec" }));
  });

  it("lets the additional PECs leave when the main PEC is missing, with a warning", async () => {
    row = { ...row, blocker: "Contribuente senza PEC: usare la raccomandata", extras: [extra("e1", LIQUIDATORE, "Liquidatore", "failed")] };
    const box = await open("Scrivi l'altra PEC");
    expect(within(box).getByRole("alert")).toHaveTextContent("La PEC principale non può partire: Contribuente senza PEC");
    expect(within(box).getByRole("status")).toHaveTextContent("PEC principale: Contribuente senza PEC");
    expect(within(box).queryByRole("button", { name: "Scrivi la PEC" })).toBeNull();
    expect(api.sendScarichi).not.toHaveBeenCalled();
    expect(within(box).getByRole("region", { name: "Altre PEC" })).toHaveTextContent("non riuscita, da riscrivere");
    click(`Scrivi PEC a ${LIQUIDATORE}`);
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/notices/a/pec", { channel: "pec", additional: true, recipient: LIQUIDATORE }));
    await within(box).findByText(LIQUIDATORE, { selector: "strong" });
    click("Torna alla PEC principale");
    expect(await within(box).findByRole("status")).toHaveTextContent("PEC principale:");
    expect(api.sendScarichi).toHaveBeenCalledTimes(1);
  });

  it("names a revoked additional PEC without its role", async () => {
    row = { ...row, message: { id: "m-old", state: "draft" }, extras: [extra("e2", CURATORE, "Curatore")] };
    comm.communications.mockResolvedValue(additional("m-old", "ritirata@pec.example.org"));
    const box = await open();
    await within(box).findByText("ritirata@pec.example.org", { selector: "strong" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Invia PEC" })).toBeEnabled());
    click("Invia PEC");
    expect(screen.getByRole("group", { name: "Conferma invio" })).toHaveTextContent("ritirata@pec.example.org (PEC aggiuntiva).");
  });
});
