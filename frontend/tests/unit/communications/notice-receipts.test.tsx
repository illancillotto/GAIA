import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NoticeReceipts } from "@/components/communications/notice-receipts";
import { message } from "./fixtures";

const api = vi.hoisted(() => ({ communications: vi.fn(), receiptBlob: vi.fn() }));
vi.mock("@/lib/communications-api", () => api);
const pec = { ...message, state: "submitted" };
const stamp = "2026-12-01T10:00:00Z";
const empty = { receipts: [], pending: [] };
beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

it("shows verified outcomes, provider details and date, plus separate unverified hints", async () => {
  api.communications.mockResolvedValue({
    receipts: [
      { id: "accepted", kind: "accepted", created_at: stamp, occurred_at: stamp, reason: null },
      { id: "delivered", kind: "delivered", created_at: stamp, occurred_at: stamp, reason: null },
      { id: "failed", kind: "not_delivered", created_at: stamp, occurred_at: null, reason: "Casella piena" },
      { id: "extension", kind: "provider_extension", created_at: stamp, occurred_at: null, reason: null },
    ],
    pending: [
      { id: "hint", created_at: stamp },
      { id: "unverified-accepted", kind: "accepted", created_at: stamp },
      { id: "unverified-delivered", kind: "delivered", created_at: stamp },
      { id: "unverified-failed", kind: "not_delivered", created_at: stamp },
    ],
  });
  render(<NoticeReceipts token="token" message={pec} />);
  expect(screen.getByRole("status")).toHaveTextContent("Caricamento");
  const panel = screen.getByRole("region", { name: "Ricevute PEC" });
  expect(within(panel).getByRole("link")).toHaveAttribute("href", "/ruolo/tributi/solleciti/registro?view=receipts&channel=pec&notice_number=1%2F2021");
  expect(await within(panel).findByText("Ricevuta di accettazione")).toBeVisible();
  expect(within(panel).getByText("Ricevuta di avvenuta consegna")).toBeVisible();
  expect(within(panel).getByText("Rapporto del gestore")).toBeVisible();
  expect(within(panel).getByText("Casella piena")).toBeVisible();
  expect(within(panel).getAllByText(/Esito · .*11:00:00/)).toHaveLength(2);
  const pending = within(panel).getByText("Ricevuta da verificare").closest("li")!;
  expect(within(pending).getByText(/Acquisita · .*11:00:00/)).toBeVisible();
  for (const kind of ["Accettazione", "Avvenuta consegna", "Mancata consegna"]) {
    const row = within(panel).getByText(`${kind} · da verificare`).closest("li")!;
    expect(within(row).getByText(/Possibile corrispondenza/)).toBeVisible();
    expect(within(row).getByRole("button", { name: "Scarica originale EML" })).toBeVisible();
  }

  const download = within(panel).getAllByRole("button", { name: "Scarica originale EML" })[0];
  api.receiptBlob.mockRejectedValueOnce(new Error()).mockResolvedValue(new Blob(["eml"]));
  fireEvent.click(download);
  expect(await within(panel).findByRole("alert")).toHaveTextContent("Download");
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:eml");
  const release = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.useFakeTimers();
  await act(async () => fireEvent.click(download));
  expect(api.receiptBlob).toHaveBeenLastCalledWith("token", pec.id, "accepted");
  await vi.advanceTimersByTimeAsync(1000);
  expect(release).toHaveBeenCalledWith("blob:eml");
  await act(async () => fireEvent.click(within(pending).getByRole("button", { name: "Scarica originale EML" })));
  expect(api.receiptBlob).toHaveBeenLastCalledWith("token", pec.id, "hint");
  expect(names).toEqual(["ricevuta_accettazione_accepted.eml", "ricevuta_rapporto_del_gestore_hint_da_verificare.eml"]);
});

it("shows empty states and retries a failed request without using late responses", async () => {
  let complete!: (result: unknown) => void, fail!: (e: Error) => void;
  api.communications.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
    .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
    .mockRejectedValueOnce(new Error()).mockResolvedValue(empty);
  const view = render(<NoticeReceipts token="token" message={message} />);
  expect(api.communications).not.toHaveBeenCalled();
  view.rerender(<NoticeReceipts token="token" message={pec} />);
  const refresh = screen.getByRole("button", { name: "Aggiorna ricevute" });
  fireEvent.click(refresh); fireEvent.click(refresh);
  expect(await screen.findByRole("alert")).toHaveTextContent("Caricamento");
  await act(async () => { complete(empty); fail(new Error()); });
  fireEvent.click(refresh);
  expect(await screen.findByText(/Nessuna ricevuta PEC acquisita/)).toBeVisible();
  view.rerender(<NoticeReceipts token="other" message={{ ...pec, channel: "email" }} />);
  expect(await screen.findByText(/Nessun rapporto del gestore disponibile/)).toBeVisible();
});

it("reads a receipt on the page, as plain text, and closes it", async () => {
  const certificate = { sender: "ufficio@pec.example.org", recipient: "ente@pec.example.org", subject: "Avviso n. 1", provider: "Gestore finto", day: "16/12/2026", time: "16:25:45", identifier: "finto.1", error: null, receipt_type: "breve" };
  const contents = [
    { certificate, text: "<b>Testo del gestore vero</b>", files: [{ name: "avviso.pdf", fingerprint: "abab" }, { name: "intero.pdf", fingerprint: null }] },
    { certificate: { ...certificate, day: null, time: null }, text: null, files: [] },
    { certificate: null, text: "Solo testo", files: [] },
    { certificate: null, text: null, files: [] },
  ];
  api.communications.mockImplementation((_token: string, path: string) => path.endsWith("/receipt-status")
    ? Promise.resolve({ receipts: [], pending: [{ id: "r1", kind: "delivered", created_at: stamp }] })
    : contents.length ? Promise.resolve(contents.shift()) : Promise.reject(new Error()));
  render(<NoticeReceipts token="token" message={pec} />);
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Visualizza" }));
  const close = () => fireEvent.click(screen.getByRole("button", { name: "Nascondi" }));
  await screen.findByRole("button", { name: "Visualizza" });
  open();
  expect(screen.getByRole("status")).toHaveTextContent("Apertura della ricevuta");
  const reader = within(await screen.findByRole("region", { name: "Contenuto: Avvenuta consegna · da verificare" }));
  expect(api.communications).toHaveBeenLastCalledWith("token", `/messages/${pec.id}/receipts/r1/content`, undefined, "GET", expect.any(AbortSignal));
  expect(reader.getByText("16/12/2026 alle 16:25:45")).toBeVisible();
  expect(reader.queryByText("Errore")).toBeNull();
  expect(reader.getByText("impronta abab")).toBeVisible();
  expect(reader.getByText("intero.pdf")).toBeVisible();
  expect(reader.getByText("<b>Testo del gestore vero</b>")).toBeInTheDocument();
  close();
  expect(screen.queryByRole("region", { name: /Contenuto/ })).toBeNull();
  open();
  expect(await screen.findByText("Avviso n. 1")).toBeVisible();
  expect(screen.queryByText("Data e ora")).toBeNull();
  close(); open();
  expect(await screen.findByText("Solo testo")).toBeVisible();
  close(); open();
  expect(await screen.findByText(/non contiene un testo leggibile/)).toBeVisible();
  close(); open();
  expect(await screen.findByRole("alert")).toHaveTextContent("Lettura della ricevuta non riuscita");
});

it("ignores a receipt that arrives after the reader is closed", async () => {
  let complete!: (value: unknown) => void, fail!: (e: Error) => void;
  api.communications.mockResolvedValueOnce({ receipts: [], pending: [{ id: "r1", kind: null, created_at: stamp }] })
    .mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
    .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  render(<NoticeReceipts token="token" message={pec} />);
  fireEvent.click(await screen.findByRole("button", { name: "Visualizza" }));
  fireEvent.click(screen.getByRole("button", { name: "Nascondi" }));
  fireEvent.click(screen.getByRole("button", { name: "Visualizza" }));
  fireEvent.click(screen.getByRole("button", { name: "Nascondi" }));
  await act(async () => { complete({ certificate: null, text: "tardi", files: [] }); fail(new Error()); });
  expect(screen.queryByText("tardi")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});
