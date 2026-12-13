import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RegisterPage from "@/app/ruolo/tributi/solleciti/registro/page";
import { DeliveryRegister } from "@/components/communications/delivery-register";
const mocks = vi.hoisted(() => ({ api: vi.fn(), blob: vi.fn(), session: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/communications-api", () => ({ communications: mocks.api, receiptBlob: mocks.blob }));
vi.mock("next/navigation", () => ({ useSearchParams: mocks.search }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: mocks.session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
const row = { id: "receipt", message_id: "message", notice_number: "001", recipient: "recipient@example.org", created_at: "2026-12-01T10:00:00Z", sender: "office@example.org", channel: "pec" };
beforeEach(() => { vi.resetAllMocks(); mocks.search.mockReturnValue(new URLSearchParams()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

it("loads after session bootstrap, distinguishes SMTP attempts, and resets pagination on search or channel change", async () => {
  mocks.session.mockReturnValue({ status: "loading" });
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("page=2")
    ? { items: [], total: 26 } : { items: [{ ...row, state: "failed", can_resend: true, error_code: "worker_error", smtp_attempts: 0 }], total: 26 }));
  const view = render(<RegisterPage />);
  expect(mocks.api).not.toHaveBeenCalled();
  mocks.session.mockReturnValue({ status: "ready", token: "" }); view.rerender(<RegisterPage />);
  expect(mocks.api).not.toHaveBeenCalled();
  mocks.session.mockReturnValue({ status: "ready", token: "token" }); view.rerender(<RegisterPage />);
  expect(await screen.findByText("Fallito")).toBeVisible();
  expect(screen.getByText("Errore del servizio di invio. Causa specifica non registrata.")).toBeVisible();
  expect(screen.getByRole("link", {name:"Reinvia"})).toHaveAttribute("href", "/ruolo/tributi/solleciti/registro/message/reinvia");
  fireEvent.click(screen.getByText("Successiva"));
  expect(await screen.findByText("Pagina 2 di 2")).toBeVisible();
  fireEvent.click(screen.getByText("Precedente"));
  expect(await screen.findByText("Pagina 1 di 2")).toBeVisible();
  fireEvent.click(screen.getByText("Successiva")); await screen.findByText("Nessun risultato.");
  fireEvent.change(screen.getByLabelText("Canale"), { target: { value: "email" } });
  expect(await screen.findByText("Pagina 1 di 2")).toBeVisible();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "A&B" } });
  await waitFor(() => expect(mocks.api.mock.lastCall?.[1]).toContain("q=A%26B&channel=email"));
});

it("shows correlated and unmatched receipts and downloads the archived original", async () => {
  mocks.api.mockImplementation((_t, path) => Promise.resolve(path.includes("view=receipts")
    ? { items: [{ ...row, state: "delivered" }, { ...row, id: "other", state: "provider_extension", notice_number: null, recipient: null, message_id: null }], total: 2 } : { items: [], total: 0 }));
  render(<DeliveryRegister token="token" />);
  fireEvent.change(screen.getByLabelText("Visualizza"), { target: { value: "receipts" } });
  expect(await screen.findByText("Non correlata")).toBeVisible();
  expect(screen.getByText("provider_extension")).toBeVisible();
  expect(screen.getAllByText("—")).toHaveLength(2);
  mocks.blob.mockRejectedValueOnce(new Error()).mockResolvedValue(new Blob(["EML"]));
  const eml = screen.getByText("Scarica EML");
  fireEvent.click(eml); await screen.findByText("Download della ricevuta non riuscito.");
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  const release = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.useFakeTimers();
  await act(async () => { fireEvent.click(eml); });
  expect(mocks.blob).toHaveBeenLastCalledWith("token", "message", "receipt");
  await vi.advanceTimersByTimeAsync(1000); expect(release).toHaveBeenCalledWith("blob:test");
});

it("discards superseded responses and lets the operator refresh after a read failure", async () => {
  let complete!: (result: unknown) => void, fail!: (e: Error) => void;
  mocks.api.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
    .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
    .mockRejectedValueOnce(new Error()).mockResolvedValue({ items: [], total: 0 });
  render(<DeliveryRegister token="token" />);
  const button = screen.getByText("Aggiorna registro");
  fireEvent.click(button); fireEvent.click(button);
  await screen.findByRole("alert");
  await act(async () => { complete({ items: [row], total: 1 }); fail(new Error()); });
  fireEvent.click(button);
  expect(await screen.findByText("Nessun risultato.")).toBeVisible();
});

it.each([
  ["pdf_access_denied", "Il servizio di invio non ha i permessi per leggere il PDF originale."],
  ["pdf_missing", "PDF originale non trovato."],
  ["pdf_unavailable", "PDF sorgente non disponibile."],
  ["smtp_connection_failed", "smtp_connection_failed"],
])("shows the recorded cause for %s", async (code, description) => {
  mocks.api.mockResolvedValue({ items: [{ ...row, state: "failed", error_code: code, smtp_attempts: 0 }], total: 1 });
  render(<DeliveryRegister token="token" />);
  expect(await screen.findByText(description)).toBeVisible();
});

it.each([["pending", "Copia in Inviati da archiviare"], ["done", "Copia in Inviati archiviata"]])("shows the IMAP copy separately from the SMTP outcome (%s)", async (status, label) => {
  mocks.api.mockResolvedValue({ items: [{ ...row, state: "submitted", sent_copy: status, smtp_attempts: 1 }], total: 1 });
  render(<DeliveryRegister token="token" />);
  expect(await screen.findByText(label)).toBeVisible();
  expect(screen.getByText("Trasmesso al provider")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Reinvia" })).toBeNull();
});

it.each(["pec", "email"])("opens the %s receipt view with an exact notice filter and switches to free text when edited", async (channel) => {
  mocks.session.mockReturnValue({ status: "ready", token: "token" });
  mocks.search.mockReturnValue(new URLSearchParams({ view: "receipts", channel, notice_number: "001" }));
  mocks.api.mockResolvedValue({ items: [], total: 0 });
  render(<RegisterPage />);
  expect(screen.getByLabelText("Visualizza")).toHaveValue("receipts");
  expect(screen.getByLabelText("Canale")).toHaveValue(channel);
  expect(screen.getByRole("searchbox")).toHaveValue("001");
  expect(mocks.api.mock.lastCall?.[1]).toContain(`notice_number=001&channel=${channel}`);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "dest@" } });
  await waitFor(() => expect(mocks.api.mock.lastCall?.[1]).toContain(`q=dest%40&channel=${channel}`));
  expect(mocks.api.mock.lastCall?.[1]).not.toContain("notice_number=");
});

it("opens the source notice of a sent dispatch for recipient changes", async () => {
  mocks.api.mockResolvedValue({
    items: [{ ...row, state: "submitted", editable_notice_id: "source-item" }], total: 1,
  });
  render(<DeliveryRegister token="token" />);
  expect(await screen.findByRole("link", { name: "Modifica avviso" })).toHaveAttribute(
    "href", "/ruolo/tributi/solleciti/modifica/source-item",
  );
});
