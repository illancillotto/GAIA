import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommunicationComposer } from "@/components/communications/composer";
import { useComposer } from "@/components/communications/use-composer";
import { ComposerForm } from "@/components/communications/composer-form";
import { message, account } from "./fixtures";
const api = vi.hoisted(() => ({ communications: vi.fn(), uploadAttachment: vi.fn(), receiptBlob: vi.fn(), rendered: vi.fn() }));
vi.mock("@/lib/communications-api", () => api);
vi.mock("@/components/communications/pdf-viewer", () => ({ CommunicationPdfViewer: (props: { onRendered: (ok: boolean) => void }) => <button onClick={() => props.onRendered(true)}>PDF caricato</button> }));
beforeEach(() => { vi.resetAllMocks(); api.communications.mockResolvedValue([]); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("uses versioned commands and reports command/upload failures", async () => {
  const onChange = vi.fn();
  const { result } = renderHook(() => useComposer({ token: "token", message, canEdit: true, onChange }));
  act(() => result.current.onRender("pdf", true));
  expect(result.current.ready).toBe(true);
  act(() => result.current.change("subject", "Corrected"));
  expect(result.current.dirty).toBe(true);
  api.communications.mockResolvedValue(message);
  await act(async () => result.current.action("save"));
  expect(api.communications.mock.calls[0]).toMatchObject(["token", "/messages/message", { subject: "Corrected", expected_version: 1 }, "PATCH"]);
  await act(async () => result.current.action("approve"));
  expect(api.communications.mock.calls[1]).toEqual(["token", "/messages/message/approve", { expected_version: 1, confirmed: true }, "POST"]);
  await act(async () => result.current.action("dispatch"));
  expect(api.communications.mock.calls[2][2]).toEqual({ expected_version: 1 });
  api.uploadAttachment.mockResolvedValue(message);
  expect(onChange).toHaveBeenLastCalledWith({ ...message, state: "queued" });
  await act(async () => result.current.upload(new File([], "test.pdf")));
  expect(onChange).toHaveBeenCalledWith(message);
  for (const failure of [new Error("stale"), "error"]) {
    api.communications.mockRejectedValue(failure);
    await act(async () => result.current.action("save"));
    expect(result.current.status.error).toBe(failure instanceof Error ? "stale" : "Operazione fallita");
    api.uploadAttachment.mockRejectedValue(failure);
    await act(async () => result.current.upload(new File([], "bad.pdf")));
    expect(result.current.status.error).toBe(failure instanceof Error ? "stale" : "Caricamento fallito");
  }
});
it("enables approval without checkboxes after PDF rendering and blocks it after unsaved changes", async () => {
  const { result } = renderHook(() => useComposer({ token: "token", message: { ...message, state: "ready" }, canEdit: true, onChange: vi.fn() }));
  const view = render(<ComposerForm message={{ ...message, state: "ready" }} accounts={[account, { ...account, id: "paused", paused: true }, { ...account, id: "ordinary", channel: "email" }]} canEdit controller={result.current} />);
  expect(screen.getByText("Conferma e approva")).toBeDisabled();
  act(() => result.current.onRender("pdf", true));
  view.rerender(<ComposerForm message={{ ...message, state: "ready" }} accounts={[account]} canEdit controller={result.current} />);
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  expect(screen.getByText("Conferma e approva")).toBeEnabled();
  api.communications.mockResolvedValue(message);
  fireEvent.click(screen.getByText("Conferma e approva"));
  await waitFor(() => expect(api.communications).toHaveBeenCalledWith(
    "token", "/messages/message/approve", { expected_version: 1, confirmed: true }, "POST"
  ));
  expect(api.communications.mock.calls.some(([, path]) => path.endsWith("/validate"))).toBe(false);
  fireEvent.change(screen.getByLabelText("Account mittente"), { target: { value: "account" } });
  fireEvent.change(screen.getByLabelText("Destinatario"), { target: { value: "new@example.org" } });
  fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "New" } });
  fireEvent.change(screen.getByLabelText("Testo"), { target: { value: "New text" } });
  fireEvent.change(screen.getByLabelText("Aggiungi allegato PDF"), { target: { files: [] } });
  api.uploadAttachment.mockResolvedValue(message);
  fireEvent.change(screen.getByLabelText("Aggiungi allegato PDF"), { target: { files: [new File([], "attachment.pdf")] } });
  await waitFor(() => expect(api.uploadAttachment).toHaveBeenCalled());
  view.rerender(<ComposerForm message={{ ...message, state: "ready" }} accounts={[account]} canEdit controller={result.current} />);
  expect(screen.getByText("Conferma e approva")).toBeDisabled();
});
it("renders read-only email with its receipt panel before message fields and keeps history errors", async () => {
  const event = { id: "submitted", kind: "state_changed", detail: { after: "submitted" }, created_at: "today" };
  api.communications.mockImplementation((_t, path) => Promise.resolve(path.endsWith("receipt-status") ? { receipts: [], pending: [] } : [event]));
  const { rerender } = render(<CommunicationComposer token="token" message={{ ...message, state: "submitted", channel: "email" }} accounts={[account]} canEdit={false} onChange={vi.fn()} />);
  expect(screen.getByText(/Comunicazione di cortesia/)).toBeInTheDocument();
  expect(screen.queryByText("Invia Email")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("PDF caricato"));
  expect(await screen.findByText("Email già inviata · trasmessa al gestore")).toBeVisible();
  expect(await screen.findByText("Nessun rapporto del gestore disponibile per questo invio.")).toBeVisible();
  expect(await screen.findByText(/state_changed/)).toHaveTextContent("submitted");
  const panel = screen.getByRole("region", { name: "Rapporti di consegna email" });
  expect(panel.compareDocumentPosition(screen.getByLabelText("Oggetto")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  api.communications.mockRejectedValue(new Error("history unavailable"));
  rerender(<CommunicationComposer token="different" message={{ ...message, state: "failed" }} accounts={[]} canEdit onChange={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("history unavailable");
});
it("discards late history success/failure after unmount", async () => {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  api.communications.mockImplementation(() => new Promise((done, fail) => { resolve = done; reject = fail; }));
  const first = render(<CommunicationComposer token="token" message={message} accounts={[]} canEdit onChange={vi.fn()} />);
  first.unmount(); await act(async () => resolve([]));
  const second = render(<CommunicationComposer token="token" message={message} accounts={[]} canEdit onChange={vi.fn()} />);
  second.unmount(); await act(async () => reject(new Error("late")));
});
it("disables approval while a command is pending and renders the ordinary email dispatch action", async () => {
  api.communications.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useComposer({ token: "token", message: { ...message, channel: "email", state: "ready" }, canEdit: true, onChange: vi.fn() }));
  act(() => { result.current.onRender("pdf", true); void result.current.action("approve"); });
  render(<ComposerForm message={{ ...message, channel: "email", state: "ready" }} accounts={[]} canEdit controller={result.current} />);
  expect(screen.getByText("Invia Email")).toBeDisabled();
  expect(screen.getByText("Conferma e approva")).toBeDisabled();
});
it("keeps failed approval validation visible in the composition form", async () => {
  api.communications.mockRejectedValue(new Error("Dati modificati, nuova revisione richiesta"));
  const { result } = renderHook(() => useComposer({ token: "token", message, canEdit: true, onChange: vi.fn() }));
  await act(async () => result.current.action("approve"));
  expect(api.communications).toHaveBeenCalledTimes(1);
  render(<ComposerForm message={message} accounts={[]} canEdit controller={result.current} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Dati modificati");
});

it("places message fields above the PDF and the approval command after it", async () => {
  render(<CommunicationComposer token="token" message={message} accounts={[account]} canEdit onChange={vi.fn()} />);
  const before = (a: Element, b: Element) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  before(screen.getByLabelText("Oggetto"), screen.getByLabelText("Anteprima allegati PDF"));
  before(screen.getByLabelText("Anteprima allegati PDF"), screen.getByRole("button", { name: "Conferma e approva" }));
  expect(screen.getByRole("heading", { name: "Componi avviso 1/2021 · PEC" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Invia PEC" })).toBeDisabled();
  await screen.findByLabelText("Storico comunicazione");
});

it.each([["Richiesta documentale", /Richiesta documentale/], [null, null]])("shows the recorded confirmation and optional note (%s)", async (reason, note) => {
  render(<CommunicationComposer token="token" message={{ ...message, eligibility_override: { confirmed: true, reason, fingerprint: "a".repeat(64) } }} accounts={[]} canEdit={false} onChange={vi.fn()} />);
  expect(await screen.findByText("Invio confermato nonostante gli avvisi")).toBeVisible();
  if (note) expect(screen.getByText(note)).toBeVisible();
  else expect(screen.getByText("Invio confermato nonostante gli avvisi").nextElementSibling).toBeEmptyDOMElement();
  expect(screen.queryByRole("button", { name: "Invia PEC" })).not.toBeInTheDocument();
});
