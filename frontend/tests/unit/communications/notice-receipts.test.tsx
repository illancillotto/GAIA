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
  expect(within(pending).queryByRole("button")).toBeNull();
  for (const kind of ["Accettazione", "Avvenuta consegna", "Mancata consegna"]) {
    const row = within(panel).getByText(`${kind} · da verificare`).closest("li")!;
    expect(within(row).getByText(/Possibile corrispondenza/)).toBeVisible();
    expect(within(row).queryByRole("button")).toBeNull();
  }

  const download = within(panel).getAllByRole("button", { name: "Scarica originale EML" })[0];
  api.receiptBlob.mockRejectedValueOnce(new Error()).mockResolvedValue(new Blob(["eml"]));
  fireEvent.click(download);
  expect(await within(panel).findByRole("alert")).toHaveTextContent("Download");
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:eml");
  const release = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.useFakeTimers();
  await act(async () => fireEvent.click(download));
  expect(api.receiptBlob).toHaveBeenLastCalledWith("token", pec.id, "accepted");
  await vi.advanceTimersByTimeAsync(1000);
  expect(release).toHaveBeenCalledWith("blob:eml");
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
