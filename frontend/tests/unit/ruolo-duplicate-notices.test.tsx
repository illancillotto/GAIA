import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CumulativeNoticeEditor } from "@/components/ruolo/solleciti/cumulative-notice-editor";
import { DuplicateNotices, type DuplicateNotice } from "@/components/ruolo/solleciti/duplicate-notices";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api", () => ({ request: mocks.request, getApiBaseUrl: () => "/api" }));
vi.mock("@/components/ruolo/solleciti/notice-recipient-picker", () => ({ NoticeRecipientPicker: () => null }));

const api = "/ruolo/tributi/solleciti/cumulativi";
const overlap = "Una posizione compare anche in un altro avviso GAIA ancora attivo";
const kept = { id: "k", number: "020210009999990", name: "Maria", subject_id: "s", tax_code: "CF", years: [2021], positions: [{ anno_tributario: 2021, codice_utenza: null, saldo_amount: "59.20" }] };
const unsent: DuplicateNotice = { id: "d", number: "020210009999990", name: "Maria Sintetica", years: [2021], created_at: "2026-10-30T14:30:14Z", batch_title: "Solleciti 2021", recipient_copy: false, cancellable: true, blocker: null };
const posted: DuplicateNotice = { ...unsent, id: "p", number: null, name: null, recipient_copy: true, cancellable: false, blocker: "È già in una spedizione Poste: annulla prima la pratica" };

beforeEach(() => { mocks.request.mockReset(); });
afterEach(cleanup);

it("cancels an unsent duplicate from Modifica avviso and reloads the cumulative", async () => {
  let blocked = true;
  mocks.request.mockImplementation((path: string) => {
    if (path === `${api}/avvisi/k`) return blocked ? Promise.reject(new Error(overlap)) : Promise.resolve(kept);
    if (path === `${api}/avvisi/k/doppioni`) return Promise.resolve([unsent, posted]);
    if (path === `${api}/avvisi/k/doppioni/d/annulla`) {
      blocked = false;
      return Promise.resolve({ id: "d", kept_item_id: "k" });
    }
    throw new Error(path);
  });
  render(<CumulativeNoticeEditor token="test" itemId="k" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(overlap);
  const row = await screen.findByRole("listitem", { name: "020210009999990 · Maria Sintetica" });
  expect(within(row).getByText(/Solleciti 2021 · generato il 30\/10\/26 · 2021/)).toBeVisible();
  const blockedRow = screen.getByRole("listitem", { name: "Senza numero · Senza nome" });
  expect(within(blockedRow).getByText("· copia per destinatario")).toBeVisible();
  expect(within(blockedRow).getByText(/Non annullabile: È già in una spedizione Poste/)).toBeVisible();
  const button = within(row).getByRole("button", { name: "Annulla doppione mai spedito" });
  expect(button).toBeDisabled();
  fireEvent.change(within(row).getByRole("textbox", { name: "Motivo dell'annullamento" }), { target: { value: "Lotto di prova mai spedito" } });
  fireEvent.click(button);
  expect(await within(await screen.findByRole("list", { name: "Avvisi inclusi" })).findByText("2021")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(mocks.request).toHaveBeenCalledWith(`${api}/avvisi/k/doppioni/d/annulla`, expect.objectContaining({
    method: "POST", body: JSON.stringify({ reason: "Lotto di prova mai spedito" }),
  }));
});

it("reports a refused cancellation and keeps the duplicate listed", async () => {
  let refuse: (error: Error) => void = () => {};
  mocks.request.mockResolvedValueOnce([unsent]).mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
  const onCancelled = vi.fn();
  render(<DuplicateNotices token="test" itemId="k" onCancelled={onCancelled} />);
  const row = await screen.findByRole("listitem", { name: "020210009999990 · Maria Sintetica" });
  fireEvent.change(within(row).getByRole("textbox"), { target: { value: "Doppione" } });
  fireEvent.click(within(row).getByRole("button"));
  expect(await within(row).findByRole("button", { name: "Annullamento…" })).toBeDisabled();
  refuse(new Error("È già in un invio PEC o email"));
  expect(await within(row).findByRole("alert")).toHaveTextContent("È già in un invio PEC o email");
  expect(within(row).getByRole("button", { name: "Annulla doppione mai spedito" })).toBeEnabled();
  expect(onCancelled).not.toHaveBeenCalled();
});

it("shows nothing without duplicates and reports a failed lookup", async () => {
  mocks.request.mockResolvedValueOnce([]);
  const empty = render(<DuplicateNotices token="test" itemId="k" onCancelled={vi.fn()} />);
  await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
  expect(empty.container).toBeEmptyDOMElement();
  empty.unmount();
  mocks.request.mockRejectedValueOnce(new Error("Avviso non trovato"));
  render(<DuplicateNotices token="test" itemId="k" onCancelled={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Avviso non trovato");
});

it("ignores a lookup that fails after leaving the page", async () => {
  let rejectOld: (error: Error) => void = () => {};
  mocks.request.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectOld = reject; }));
  const view = render(<DuplicateNotices token="test" itemId="k" onCancelled={vi.fn()} />);
  view.unmount();
  rejectOld(new Error("Risposta precedente"));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});
