import { useEffect } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommunicationsAccess } from "@/components/communications/workspace";
import { useCommunicationsWorkspace } from "@/components/communications/use-workspace";
import { SollecitiNavigation } from "@/components/communications/navigation";
import PecPage from "@/app/ruolo/tributi/solleciti/pec/page";
import EmailPage from "@/app/ruolo/tributi/solleciti/email/page";
import { candidate, message, account, template, session } from "./fixtures";
const templatePreview = { subject: "Avviso", body: "Corpo", source_sha256: "a".repeat(64) };
const mocks = vi.hoisted(() => ({ api: vi.fn(), session: vi.fn(), previewReady: true }));
vi.mock("@/lib/communications-api", () => ({ communications: mocks.api }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: mocks.session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/communications/composer", () => ({ CommunicationComposer: ({ message: value, canEdit }: { message: typeof message; canEdit: boolean }) => <p data-editable={canEdit}>Composer {value.id}</p> }));
vi.mock("@/components/communications/source-preview", () => ({ SourcePreview: ({ onReady }: { onReady: (hash: string) => void }) => { useEffect(() => onReady(mocks.previewReady ? "a".repeat(64) : ""), [onReady]); return <><p>Anteprima immediata</p><button onClick={() => onReady("a".repeat(64))}>Completa rendering</button></>; } }));
beforeEach(() => {
  vi.resetAllMocks(); mocks.previewReady = true; mocks.session.mockReturnValue(session);
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [candidate], total: 26 } : path === "/accounts" ? [account, { ...account, channel: "email", id: "ordinary" }] : path === "/templates" ? [template, { ...template, id: "email-template", channel: "email" }] : path.includes("template-preview?") ? templatePreview : message));
});
afterEach(cleanup);

it.each(["pec", "email"] as const)("explains archive access in the %s message and keeps the existing PDF preview", async (channel) => {
  const body = "Utenza 0001234 PIN: 0007654";
  mocks.api.mockImplementation((_token, path) => Promise.resolve(
    path.includes("candidates?") ? { items: [candidate], total: 1 }
      : path === "/accounts" ? [{ ...account, channel }]
      : path === "/templates" ? [{ ...template, channel }]
      : path.includes("template-preview?") ? { ...templatePreview, body, portal_access_source: "archive" }
      : message
  ));
  render(<CommunicationsAccess channel={channel} />);
  fireEvent.click(await screen.findByRole("row", { name: "Apri avviso 1/2021" }));
  expect(await screen.findByText(/Codice utenza e PIN ICATASTO recuperati dall’archivio GAIA/)).toHaveTextContent("il PDF allegato resta invariato");
  expect(screen.getByLabelText("Testo")).toHaveValue(body);
  expect(screen.getByText("Anteprima immediata")).toBeVisible();
  fireEvent.click(screen.getByText("Crea bozza e snapshot PDF"));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith("synthetic", "/messages", expect.objectContaining({ body, expected_source_sha256: "a".repeat(64) })));
  expect(mocks.api.mock.calls.some(([, path]) => path.includes("complete-portal-snapshot"))).toBe(false);
});
it.each(["pec", "email"] as const)("offers only approved %s templates and preserves the selected template in the draft", async (channel) => {
  const available = { ...template, id: "approved", channel };
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [candidate], total: 1 } : path === "/accounts" ? [account] : path === "/templates" ? [available, { ...available, id: "draft", name: "Non approvato", status: "draft" }, { ...available, id: "other", name: "Altro canale", channel: channel === "pec" ? "email" : "pec" }] : path.includes("template-preview?") ? templatePreview : message));
  render(<CommunicationsAccess channel={channel} />);
  fireEvent.click(await screen.findByRole("row", { name: "Apri avviso 1/2021" }));
  const panel = screen.getByRole("complementary", { name: "Composizione avviso" });
  const picker = within(panel).getByLabelText("Template approvato");
  expect(within(picker).getAllByRole("option")).toHaveLength(2);
  fireEvent.change(picker, { target: { value: "approved" } });
  expect(picker).toHaveValue("approved");
  expect(within(panel).getByText(/CF SYNTHETIC/)).toHaveTextContent("2021 · 10.00 €");
  expect(within(panel).getByText(/Oggetto e testo vengono caricati/)).toBeVisible();
  await waitFor(() => expect(within(panel).getByLabelText("Oggetto")).toHaveValue("Avviso"));
  expect(within(panel).getByLabelText("Testo")).toHaveValue("Corpo");
  fireEvent.change(within(panel).getByLabelText("Oggetto"), { target: { value: "Personalizzato" } });
  fireEvent.change(picker, { target: { value: "" } });
  expect(within(panel).getByLabelText("Oggetto")).toHaveValue("Personalizzato");
  fireEvent.change(picker, { target: { value: "approved" } });
  await waitFor(() => expect(within(panel).getByLabelText("Oggetto")).toHaveValue("Avviso"));
  fireEvent.change(within(panel).getByLabelText("Oggetto"), { target: { value: "Personalizzato" } });
  fireEvent.click(within(panel).getByText("Crea bozza e snapshot PDF"));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith("synthetic", "/messages", expect.objectContaining({ template_id: "approved", subject: "Personalizzato", body: "Corpo" })));
});
it("explains unavailable templates and places the PDF before the draft command", async () => {
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [candidate], total: 1 } : []));
  render(<EmailPage />);
  fireEvent.click(await screen.findByRole("row", { name: "Apri avviso 1/2021" }));
  expect(screen.getByText(/Nessun template EMAIL approvato disponibile/)).toHaveTextContent("Un amministratore deve creare e approvare una versione");
  const preview = screen.getByText("Anteprima immediata");
  const create = screen.getByText("Crea bozza e snapshot PDF");
  expect(preview.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
it("checks session, module and read permissions before loading any protected data", () => {
  for (const value of [{ status: "checking" }, { ...session, token: null }, { ...session, currentUser: null }, { ...session, currentUser: { ...session.currentUser, enabled_modules: [] } }, { ...session, grantedSectionKeys: [] }]) {
    mocks.session.mockReturnValue(value);
    const view = render(<CommunicationsAccess channel="pec" />);
    expect(screen.getByText(/Verifica accesso|Accesso non autorizzato/)).toBeInTheDocument();
    view.unmount();
  }
  expect(mocks.api).not.toHaveBeenCalled();
});
it("uses server-side filters/pagination and builds an individual draft from a verified contact", async () => {
  render(<PecPage />);
  await screen.findByText(/Contribuente sintetico/);
  for (const [label, value] of [["Cerca nominativo, CF o avviso", "Synthetic"], ["Recapito", "false"], ["Presenza PEC", "true"], ["Presenza email", "false"], ["Stato", "draft"], ["Account", "account"], ["Dal", "2026-01-01"], ["Al", "2026-12-31"], ["Lotto (UUID)", "batch"], ["Pagamento", "unpaid"], ["Notifica", "nessuna_evidenza"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  await waitFor(() => expect(mocks.api.mock.calls.some((call) => call[1].includes("q=Synthetic") && call[1].includes("year=2021"))).toBe(true));
  fireEvent.click(await screen.findByRole("button", { name: "Carica altri" }));
  await waitFor(() => expect(mocks.api.mock.calls.some(([, path]) => path.includes("candidates?page=2&"))).toBe(true));
  fireEvent.click(screen.getByText("Aggiorna stati"));
  fireEvent.click(screen.getByLabelText("Seleziona 1/2021"));
  expect(screen.getByLabelText("Recapito verificato")).toHaveValue("recipient@example.org");
  fireEvent.click(screen.getByLabelText("Seleziona 1/2021"));
  expect(screen.queryByLabelText("Nuova comunicazione")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("row", { name: "Apri avviso 1/2021" }));
  fireEvent.change(screen.getByLabelText("Account", { selector: "section select" }), { target: { value: "account" } });
  fireEvent.change(screen.getByLabelText("Recapito verificato"), { target: { value: "checked@example.org" } });
  fireEvent.change(screen.getByLabelText("Template approvato"), { target: { value: "template" } });
  await waitFor(() => expect(screen.getByLabelText("Oggetto")).toHaveValue("Avviso"));
  fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "Personalizzato" } });
  fireEvent.change(screen.getByLabelText("Testo"), { target: { value: "Testo" } });
  fireEvent.click(screen.getByText("Crea bozza e snapshot PDF"));
  await screen.findByText("Composer message");
  expect(mocks.api.mock.calls.find((call) => call[1] === "/messages")?.[2]).toMatchObject({ channel: "pec", purpose: "pec_notice", account_id: "account", template_id: "template", recipient: "checked@example.org", expected_source_sha256: "a".repeat(64) });
});
it("opens cancelled history and a fresh email revision, preserving ordinary email policy", async () => {
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [{ ...candidate, pec: null, message_id: "message", communication_state: "cancelled", last_event_at: "today" }], total: 1 } : path === "/accounts" ? [account] : path === "/templates" ? [template] : { ...message, channel: "email" }));
  render(<EmailPage />);
  fireEvent.click(await screen.findByRole("row", { name: "Apri avviso 1/2021" }));
  await screen.findByText("Composer message");
  fireEvent.click(screen.getByText("Aggiorna stati"));
  fireEvent.click(screen.getByText("Nuova revisione"));
  fireEvent.click(screen.getByText("Crea bozza e snapshot PDF"));
  await screen.findByText("Composer message");
  expect(mocks.api.mock.calls.find((call) => call[1] === "/messages")?.[2]).toMatchObject({ channel: "email", purpose: "courtesy", account_id: null, template_id: null, subject: null, body: null });
});
it("allows a read-only operator and super administrator to inspect history without composition", async () => {
  mocks.session.mockReturnValue({ ...session, currentUser: { role: "super_admin", enabled_modules: [] }, grantedSectionKeys: ["ruolo.tributi.view"] });
  const view = render(<PecPage />);
  await screen.findByText(/Contribuente sintetico/);
  expect(screen.getByRole("row", { name: "Apri avviso 1/2021" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByLabelText("Seleziona 1/2021")).toBeDisabled();
  expect(mocks.api.mock.calls.some((call) => call[1] === "/accounts")).toBe(false);
  view.unmount();
  mocks.session.mockReturnValue({ ...session, currentUser: { role: "operator", enabled_modules: ["ruolo"] } });
  render(<PecPage />); await screen.findByText(/Contribuente sintetico/);
  expect(screen.queryByText("Amministrazione comunicazioni")).not.toBeInTheDocument();
});
it("reports loading and command failures, ignores stale responses and uses fallback error text", async () => {
  const { result, unmount } = renderHook(() => useCommunicationsWorkspace("token", "pec", true));
  await waitFor(() => expect(result.current.status.loading).toBe(false));
  await act(async () => result.current.create());
  for (const failure of [new Error("Denied"), "error"]) {
    mocks.api.mockRejectedValue(failure);
    await act(async () => result.current.open({ ...candidate, message_id: "message" }));
    expect(result.current.status.error).toBe(failure instanceof Error ? "Denied" : "Operazione fallita");
    await act(async () => result.current.open({ ...candidate, pec: null }));
    expect(result.current.compose.recipient).toBe("");
    await act(async () => result.current.create());
    expect(result.current.status.error).toBe(failure instanceof Error ? "Denied" : "Operazione fallita");
    act(() => result.current.setMessage(message));
    await act(async () => result.current.refresh());
  }
  unmount();
  let resolve!: (value: unknown) => void;
  mocks.api.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const late = renderHook(() => useCommunicationsWorkspace("token", "pec", true));
  late.unmount(); await act(async () => resolve([]));
  mocks.api.mockRejectedValue(new Error("Unavailable"));
  const failed = render(<PecPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unavailable"); failed.unmount();
  let reject!: (reason: unknown) => void;
  mocks.api.mockImplementation(() => new Promise((_done, fail) => { reject = fail; }));
  const lateFailure = renderHook(() => useCommunicationsWorkspace("token", "pec", false));
  lateFailure.unmount(); await act(async () => reject(new Error("late")));
});
it("keeps generated/Posta Online tab actions and both channel routes accessible", () => {
  const onChange = vi.fn();
  const { rerender } = render(<SollecitiNavigation tab="generati" onChange={onChange} />);
  fireEvent.click(screen.getByRole("tab", { name: "Posta Online" }));
  expect(onChange).toHaveBeenLastCalledWith("poste");
  rerender(<SollecitiNavigation tab="poste" onChange={onChange} />);
  fireEvent.click(screen.getByRole("tab", { name: "Solleciti generati" }));
  expect(onChange).toHaveBeenLastCalledWith("generati");
  expect(screen.getByRole("link", {name: "Prove invio Email"})).toHaveAttribute("href", "/prove-email");
  expect(screen.getByText("Invio PEC")).toHaveAttribute("href", "/ruolo/tributi/solleciti/pec");
});
it("leaves missing contacts visible and requires an explicit verified address", async () => {
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [{ ...candidate, pec: null }], total: 1 } : []));
  render(<PecPage />);
  await screen.findByText("Da verificare");
  fireEvent.click(screen.getByLabelText("Seleziona 1/2021"));
  expect(screen.getByLabelText("Recapito verificato")).toHaveValue("");
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
});

it("keeps the selected notice and fields in the right panel while the candidate list remains available", async () => {
  const second = { ...candidate, id: "second", notice_number: "2/2021", pec: "second@example.org" };
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [candidate, second], total: 2 } : path === "/accounts" ? [account] : path === "/templates" ? [] : { ...message, source_entity_id: second.id, notice_number: second.notice_number }));
  render(<PecPage />);
  const list = screen.getByRole("region", { name: "Elenco avvisi" });
  const panel = screen.getByRole("complementary", { name: "Composizione avviso" });
  expect(within(panel).getByText("Composizione e documento")).toBeInTheDocument();
  await within(list).findByRole("row", { name: "Apri avviso 1/2021" });
  fireEvent.click(within(list).getByRole("row", { name: "Apri avviso 1/2021" }));
  expect(within(panel).getByRole("heading", { name: "Componi avviso 1/2021" })).toBeInTheDocument();
  fireEvent.change(within(panel).getByLabelText("Oggetto"), { target: { value: "Solo primo avviso" } });
  fireEvent.click(within(list).getByRole("row", { name: "Apri avviso 2/2021" }));
  expect(within(panel).getByRole("heading", { name: "Componi avviso 2/2021" })).toBeInTheDocument();
  expect(within(panel).getByLabelText("Recapito verificato")).toHaveValue("second@example.org");
  expect(within(panel).getByLabelText("Oggetto")).toHaveValue("");
  fireEvent.click(within(panel).getByRole("button", { name: "Crea bozza e snapshot PDF" }));
  await within(panel).findByText("Composer message");
  fireEvent.click(within(list).getByLabelText("Seleziona 1/2021"));
  expect(within(panel).queryByText("Composer message")).not.toBeInTheDocument();
  expect(within(panel).getByLabelText("Recapito verificato")).toHaveValue("recipient@example.org");
});

it("clears the old document during an existing-message load and releases busy after failure", async () => {
  const { result } = renderHook(() => useCommunicationsWorkspace("token", "pec", true));
  await waitFor(() => expect(result.current.status.loading).toBe(false));
  await act(async () => result.current.open({ ...candidate, message_id: message.id }));
  expect(result.current.message).toEqual(message);
  let rejectLoad!: (reason: Error) => void;
  mocks.api.mockImplementation(() => new Promise((_resolve, reject) => { rejectLoad = reject; }));
  let opening!: Promise<void>;
  act(() => { opening = result.current.open({ ...candidate, message_id: "unavailable" }); });
  expect(result.current.status.busy).toBe(true);
  expect(result.current.message).toBeNull();
  expect(result.current.selected).toBeNull();
  await act(async () => { rejectLoad(new Error("Documento non disponibile")); await opening; });
  expect(result.current.status.busy).toBe(false);
  expect(result.current.status.error).toBe("Documento non disponibile");
  expect(result.current.message).toBeNull();
  await act(async () => result.current.open(candidate));
  expect(result.current.selected).toEqual(candidate);
  expect(result.current.status.error).toBe("");
  expect(result.current.status.busy).toBe(false);
});

it.each(["pec", "email"] as const)("defaults %s to contacts present from the first request and allows changing the filter", async (channel) => {
  render(<CommunicationsAccess channel={channel} />);
  const label = channel === "pec" ? "Presenza PEC" : "Presenza email";
  const other = channel === "pec" ? "email" : "pec";
  expect(screen.getByLabelText(label)).toHaveValue("true");
  expect(screen.getByLabelText(other === "pec" ? "Presenza PEC" : "Presenza email")).toHaveValue("");
  await screen.findByText(/Contribuente sintetico/);
  const requests = () => mocks.api.mock.calls.filter((call) => call[1].includes("/ruolo/candidates?")).map((call) => new URL(call[1], "http://localhost").searchParams);
  expect(requests()[0].get(`has_${channel}`)).toBe("true");
  expect(requests()[0].get(`has_${other}`)).toBeNull();
  fireEvent.change(screen.getByLabelText(label), { target: { value: "" } });
  await waitFor(() => expect(requests().at(-1)?.get(`has_${channel}`)).toBeNull());
  fireEvent.change(screen.getByLabelText(label), { target: { value: "false" } });
  await waitFor(() => expect(requests().at(-1)?.get(`has_${channel}`)).toBe("false"));
});

it("opens preview on checkbox selection and row activation, blocking drafts until the selected PDF is rendered", async () => {
  mocks.previewReady = false;
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  await waitFor(() => expect(screen.getByLabelText("Oggetto")).toHaveValue("Avviso"));
  expect(screen.getByText("Anteprima immediata")).toBeInTheDocument();
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
  expect(mocks.api.mock.calls.some((call) => call[1] === "/messages")).toBe(false);
  fireEvent.click(screen.getByText("Completa rendering"));
  await waitFor(() => expect(screen.getByText("Crea bozza e snapshot PDF")).toBeEnabled());
  fireEvent.click(screen.getByLabelText("Seleziona 1/2021"));
  fireEvent.click(screen.getByRole("row", { name: "Apri avviso 1/2021" }));
  expect(screen.getByText("Anteprima immediata")).toBeInTheDocument();
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
  await waitFor(() => expect(screen.getByLabelText("Oggetto")).toHaveValue("Avviso"));
});

it("shows template errors, blocks draft creation, and fills the text after retry", async () => {
  let attempts = 0;
  mocks.api.mockImplementation((_token, path) => {
    if (path.includes("template-preview?")) return ++attempts === 1 ? Promise.reject(new Error("Variabile template mancante: pin_utenza")) : Promise.resolve(templatePreview);
    return Promise.resolve(path.includes("candidates?") ? { items: [candidate], total: 1 } : path === "/templates" ? [template] : []);
  });
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Variabile template mancante: pin_utenza");
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
  fireEvent.click(screen.getByText("Riprova testo"));
  await waitFor(() => expect(screen.getByText("Crea bozza e snapshot PDF")).toBeEnabled());
  expect(screen.getByLabelText("Oggetto")).toHaveValue("Avviso");
  expect(screen.getByLabelText("Testo")).toHaveValue("Corpo");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("activates notice rows with Enter or Space and keeps checkbox keys and clicks independent", async () => {
  render(<PecPage />);
  const row = await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  expect(row).toHaveAttribute("tabindex", "0");
  expect(screen.queryByRole("button", { name: "Componi", exact: true })).not.toBeInTheDocument();
  fireEvent.keyDown(row, { key: "Escape" });
  expect(screen.queryByLabelText("Recapito verificato")).not.toBeInTheDocument();
  fireEvent.keyDown(row, { key: "Enter" });
  expect(screen.getByLabelText("Recapito verificato")).toHaveValue(candidate.pec);
  await waitFor(() => expect(screen.getByLabelText("Oggetto")).toHaveValue("Avviso"));
  fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "Da conservare" } });
  fireEvent.keyDown(screen.getByLabelText("Seleziona 1/2021"), { key: "Enter" });
  expect(screen.getByLabelText("Oggetto")).toHaveValue("Da conservare");
  fireEvent.keyDown(row, { key: " " });
  expect(screen.getByLabelText("Oggetto")).toHaveValue("");
  fireEvent.click(screen.getByLabelText("Seleziona 1/2021"));
  expect(screen.queryByLabelText("Recapito verificato")).not.toBeInTheDocument();
  fireEvent.click(within(row).getByText(/Contribuente sintetico/));
  expect(screen.getByLabelText("Recapito verificato")).toHaveValue(candidate.pec);
});

it("blocks row activation for read-only drafts but opens existing history", async () => {
  mocks.session.mockReturnValue({ ...session, grantedSectionKeys: ["ruolo.tributi.view"] });
  const history = { ...candidate, id: "history", notice_number: "2/2021", message_id: "message" };
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items: [candidate, history], total: 2 } : path === "/templates" ? [] : message));
  render(<PecPage />);
  const blocked = await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  expect(blocked).toHaveAttribute("tabindex", "-1");
  fireEvent.click(blocked); fireEvent.keyDown(blocked, { key: "Enter" });
  expect(screen.queryByLabelText("Recapito verificato")).not.toBeInTheDocument();
  expect(mocks.api.mock.calls.some((call) => call[1].startsWith("/messages"))).toBe(false);
  const existing = screen.getByRole("row", { name: "Apri avviso 2/2021" });
  expect(existing).toHaveAttribute("aria-disabled", "false");
  fireEvent.click(existing);
  await screen.findByText("Composer message");
});

it("blocks additional row and revision actions while loading history and recovers after failure", async () => {
  const history = { ...candidate, message_id: "message", communication_state: "cancelled" };
  let rejectLoad!: (reason: Error) => void;
  mocks.api.mockImplementation((_token, path) => path.startsWith("/messages/") ? new Promise((_resolve, reject) => { rejectLoad = reject; }) : Promise.resolve(path.includes("candidates?") ? { items: [history], total: 1 } : []));
  render(<PecPage />);
  const row = await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  fireEvent.click(row);
  expect(row).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByRole("button", { name: "Nuova revisione" })).toBeDisabled();
  fireEvent.click(row); fireEvent.keyDown(row, { key: " " });
  expect(mocks.api.mock.calls.filter((call) => call[1].startsWith("/messages/"))).toHaveLength(1);
  await act(async () => rejectLoad(new Error("Storico non disponibile")));
  expect(screen.getByRole("alert")).toHaveTextContent("Storico non disponibile");
  expect(row).toHaveAttribute("aria-disabled", "false");
  fireEvent.click(screen.getByRole("button", { name: "Nuova revisione" }));
  expect(screen.getByLabelText("Recapito verificato")).toHaveValue(candidate.pec);
  expect(mocks.api.mock.calls.filter((call) => call[1].startsWith("/messages/"))).toHaveLength(1);
});


it("shows the postal reservation blocker before the form while keeping incomplete text visible", async () => {
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? {items:[candidate],total:1} : path === "/accounts" ? [account] : path === "/templates" ? [template] : path.includes("template-preview?") ? { ...templatePreview, body: "Accesso [Da verificare: pin_utenza]", missing_variables: ["pin_utenza"], send_blockers: ["Prenotazione Poste in corso o spedizione non riconciliata con questo avviso"] } : path.includes("override-preview?") ? { warnings: ["Prenotazione Poste in corso o spedizione non riconciliata con questo avviso"], fingerprint: "c".repeat(64) } : message));
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  await waitFor(() => expect(screen.getByLabelText("Oggetto")).toHaveValue("Avviso"));
  expect(screen.getByLabelText("Testo")).toHaveValue("Accesso [Da verificare: pin_utenza]");
  expect(screen.getByText(/Testo incompleto: dati mancanti/)).toBeVisible();
  const blocker = await screen.findByText(/Prenotazione Poste in corso/);
  expect(screen.getByRole("button", { name: "Crea bozza con conferma" })).toBeDisabled();
  expect(blocker).toBeVisible();
  expect(screen.getByText(/CF SYNTHETIC/).compareDocumentPosition(blocker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(blocker.compareDocumentPosition(screen.getByLabelText("Recapito verificato")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
  expect(mocks.api.mock.calls.some(([,path,request]) => path === "/messages" && request?.method === "POST")).toBe(false);
});

it("repairs the PDF explicitly, reports refusal, and reloads completed text after success", async () => {
  let repaired = false;
  let attempts = 0;
  mocks.api.mockImplementation((_token, path) => {
    if (path.includes("complete-portal-snapshot?")) {
      if (++attempts === 1) return Promise.reject(new Error("Archivio da verificare"));
      repaired = true;
      return Promise.resolve({source_sha256:"a".repeat(64)});
    }
    return Promise.resolve(path.includes("candidates?") ? {items:[candidate],total:1} : path === "/templates" ? [template] : path === "/accounts" ? [account] : path.includes("template-preview?") ? {...templatePreview,missing_variables:repaired ? [] : ["pin_utenza"],send_blockers:[]} : message);
  });
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  const repair = await screen.findByText("Crea nuova revisione PDF con credenziali");
  fireEvent.click(repair);
  expect(await screen.findByText("Archivio da verificare")).toBeVisible();
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
  fireEvent.click(repair);
  await waitFor(() => expect(screen.queryByText("Testo incompleto:", {exact:false})).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByText("Crea bozza e snapshot PDF")).toBeEnabled());
  expect(screen.queryByText("Archivio da verificare")).not.toBeInTheDocument();
});

it.each(["pec", "email"] as const)("filters STEP from the first page and labels managed rows in %s", async (channel) => {
  const managed = { ...candidate, id: "managed", notice_number: "2/2021", step_assigned: true };
  mocks.api.mockImplementation((_token, path: string) => {
    if (!path.includes("candidates?")) return Promise.resolve([]);
    const filter = new URLSearchParams(path.split("?")[1]).get("step_assigned");
    const items = filter === "false" ? [candidate] : filter === "true" ? [managed] : [candidate, managed];
    return Promise.resolve({ items, total: 50 });
  });
  render(<CommunicationsAccess channel={channel} />);
  const filter = await screen.findByLabelText("Gestione STEP");
  expect(filter).toHaveDisplayValue("Escludi STEP");
  await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  expect(screen.queryByText("In gestione a STEP")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Carica altri" }));
  await waitFor(() => expect(mocks.api.mock.calls.some(([, path]) => path.includes("candidates?page=2&"))).toBe(true));
  fireEvent.change(filter, { target: { value: "" } });
  const managedRow = await screen.findByRole("row", { name: "Apri avviso 2/2021" });
  expect(within(managedRow).getByText("In gestione a STEP")).toBeVisible();
  expect(within(screen.getByRole("row", { name: "Apri avviso 1/2021" })).queryByText("In gestione a STEP")).toBeNull();
  expect(screen.getByText("Mostrati 2 di 50")).toBeVisible();
  expect(mocks.api.mock.calls.filter(([, path]) => path.includes("candidates?")).at(-1)![1]).toContain("page=1&page_size=25&");
  fireEvent.change(filter, { target: { value: "true" } });
  await waitFor(() => expect(screen.queryByRole("row", { name: "Apri avviso 1/2021" })).toBeNull());
  expect(screen.getByText("In gestione a STEP")).toBeVisible();
});

it.each(["pec", "email"] as const)("labels payment states in the %s list and sends the accounting code selected in the filter", async (channel) => {
  const items = [
    { ...candidate, payment_state: "paid, partial, unpaid" },
    { ...candidate, id: "excess", notice_number: "2/2021", payment_state: "da_verificare, overpaid, to_review" },
    { ...candidate, id: "missing", notice_number: "3/2021", payment_state: null },
  ];
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?") ? { items, total: items.length } : []));
  render(<CommunicationsAccess channel={channel} />);
  const firstRow = await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  const payments = within(firstRow).getByRole("group", { name: "Stato pagamento" });
  for (const label of ["Pagato", "Pagato in parte", "Non pagato"]) {
    expect(within(payments).getByText(label)).toBeVisible();
  }
  const excess = within(screen.getByRole("row", { name: "Apri avviso 2/2021" }));
  expect(excess.getByText("Eccedenza")).toBeVisible();
  expect(excess.getByText("Da verificare")).toBeVisible();
  expect(within(screen.getByRole("row", { name: "Apri avviso 3/2021" })).getByText("Da verificare")).toBeVisible();
  const filter = screen.getByRole("combobox", { name: "Pagamento" });
  expect(filter).toHaveValue(channel === "pec" ? "not_settled" : "");
  const firstRequest = mocks.api.mock.calls.find(([, path]) => path.includes("candidates?"))![1];
  expect(new URLSearchParams(firstRequest.split("?")[1]).get("payment_state")).toBe(
    channel === "pec" ? "not_settled" : null,
  );
  expect(within(filter).getByRole("option", { name: "Escludi saldati" })).toHaveValue("not_settled");
  for (const [value, label] of [["unpaid", "Non pagato"], ["partial", "Pagato in parte"], ["paid", "Pagato"], ["overpaid", "Eccedenza"], ["to_review", "Da verificare"]]) {
    expect(within(filter).getByRole("option", { name: label })).toHaveValue(value);
  }
  fireEvent.change(filter, { target: { value: "partial" } });
  await waitFor(() => expect(mocks.api.mock.calls.some(([, path]) => path.includes("payment_state=partial"))).toBe(true));
  fireEvent.change(filter, { target: { value: "" } });
  await waitFor(() => {
    const requests = mocks.api.mock.calls.filter(([, path]) => path.includes("candidates?"));
    expect(requests.at(-2)?.[1]).toContain("payment_state=partial");
    expect(requests.at(-1)?.[1]).not.toContain("payment_state=");
  });
});

it.each(["pec", "email"] as const)("filters %s by confirmed postal shipments and resets the page", async channel => {
  const sent = { ...candidate, id: "mailed", notice_number: "2/2021" };
  mocks.api.mockImplementation((_token, path) => {
    if (!path.includes("candidates?")) return Promise.resolve([]);
    const params = new URLSearchParams(path.split("?")[1]);
    return Promise.resolve(params.get("only_postal_sent") === "true"
      ? { items: [sent], total: 1 }
      : { items: [candidate, sent], total: 26 });
  });
  render(<CommunicationsAccess channel={channel} />);
  const filter = screen.getByLabelText("Spedizione Poste");
  expect(filter).toHaveDisplayValue("Tutti gli avvisi");
  await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  fireEvent.click(screen.getByRole("button", { name: "Carica altri" }));
  await waitFor(() => expect(mocks.api.mock.calls.some(([, path]) => path.includes("candidates?page=2&"))).toBe(true));
  fireEvent.change(filter, { target: { value: "true" } });
  await screen.findByText("Mostrati 1 di 1");
  expect(screen.queryByRole("row", { name: "Apri avviso 1/2021" })).toBeNull();
  expect(screen.getByRole("row", { name: "Apri avviso 2/2021" })).toBeVisible();
  const query = new URLSearchParams(mocks.api.mock.calls.filter(([, path]) => path.includes("candidates?")).at(-1)![1].split("?")[1]);
  expect([query.get("page"), query.get("step_assigned"), query.get("has_" + channel)]).toEqual(["1", "false", "true"]);
  fireEvent.change(filter, { target: { value: "" } });
  await screen.findByRole("row", { name: "Apri avviso 1/2021" });
});

it.each([["pec", ""], ["email", " Copia richiesta "]] as const)("lets any operator send %s after confirming the warnings", async (channel, note) => {
  const fingerprint = "b".repeat(64);
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("override-preview?")
    ? { warnings: ["Sollecito non eleggibile: saldo_non_esigibile, storico_non_verificato", "Prenotazione Poste in corso"], fingerprint }
    : path.includes("candidates?") ? { items: [candidate], total: 1 }
    : path === "/accounts" ? [account] : path === "/templates" ? [{ ...template, channel }]
    : path.includes("template-preview?") ? { ...templatePreview, send_blockers: ["Sollecito non eleggibile: saldo_non_esigibile"] } : message));
  render(<CommunicationsAccess channel={channel} />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  expect(await screen.findByText("Saldo non positivo o stato contabile non ammissibile.")).toBeVisible();
  expect(screen.getByText("Manca uno storico collegato e verificato.")).toBeVisible();
  expect(screen.getByText("Prenotazione Poste in corso")).toBeVisible();
  expect(screen.queryByText(/Invio bloccato/)).not.toBeInTheDocument();
  const create = screen.getByRole("button", { name: "Crea bozza con conferma" });
  expect(create).toBeDisabled();
  expect(screen.getByText("Crea bozza e snapshot PDF")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Nota (facoltativa)"), { target: { value: note } });
  fireEvent.click(screen.getByLabelText("Ho verificato questi punti e confermo l'invio"));
  await waitFor(() => expect(create).toBeEnabled());
  fireEvent.click(create);
  expect(await screen.findByText("Composer message")).toBeVisible();
  expect(mocks.api).toHaveBeenCalledWith("synthetic", "/messages", expect.objectContaining({
    channel, eligibility_override: { confirmed: true, reason: note.trim() || null, fingerprint },
  }));
});

it("keeps identity mismatches blocking with the reason returned by the check", async () => {
  mocks.api.mockImplementation((_token, path) => path.includes("override-preview?")
    ? Promise.reject(new Error("Sollecito non eleggibile: destinatario_discordante"))
    : Promise.resolve(path.includes("candidates?") ? { items: [candidate], total: 1 } : path === "/templates" ? [template]
      : path.includes("template-preview?") ? { ...templatePreview, send_blockers: ["Sollecito non eleggibile: destinatario_discordante"] } : []));
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  expect(await screen.findByText(/destinatario_discordante/)).toBeVisible();
  expect(screen.getByText("Invio bloccato:")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Crea bozza con conferma" })).not.toBeInTheDocument();
});

it.each(["admin", "super_admin"])("reopens a confirmed draft for %s with edit rights", async (role) => {
  mocks.session.mockReturnValue({ ...session, currentUser: { ...session.currentUser, role } });
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?")
    ? { items: [{ ...candidate, message_id: message.id }], total: 1 }
    : path.includes("/messages/") ? { ...message, eligibility_override: { confirmed: true, reason: null } } : []));
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Apri avviso 1/2021"));
  expect(await screen.findByText("Composer message")).toHaveAttribute("data-editable", "true");
});

it("shows no warning for an eligible custom message and reports a failed check", async () => {
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("override-preview?")
    ? { warnings: [], fingerprint: null } : path.includes("candidates?") ? { items: [candidate], total: 1 } : []));
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  await waitFor(() => expect(mocks.api.mock.calls.some(([, path]) => path.includes("override-preview?"))).toBe(true));
  await waitFor(() => expect(screen.queryByText("Verifica degli avvisi in corso...")).not.toBeInTheDocument());
  expect(screen.queryByLabelText("Avvisi prima dell'invio")).not.toBeInTheDocument();
  cleanup();
  mocks.api.mockImplementation((_token, path) => path.includes("override-preview?")
    ? Promise.reject(undefined)
    : Promise.resolve(path.includes("candidates?") ? { items: [candidate], total: 1 } : []));
  render(<PecPage />);
  fireEvent.click(await screen.findByLabelText("Seleziona 1/2021"));
  expect(await screen.findByText("Verifica degli avvisi non riuscita")).toBeVisible();
  expect(screen.queryByText("Crea bozza con conferma")).not.toBeInTheDocument();
});

it.each([
  ["submitted", "PEC già inviata · in attesa di ricevute"],
  ["queued", "In coda"],
  ["accepted", "PEC accettata dal gestore"],
  ["delivered", "PEC consegnata"],
  ["not_delivered", "PEC non consegnata"],
  ["future_status", "future_status"],
])("shows the recorded channel state %s on the notice row", async (state, label) => {
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?")
    ? { items: [{ ...candidate, message_id: message.id, communication_state: state }], total: 1 }
    : []));
  render(<PecPage />);
  const row = await screen.findByRole("row", { name: "Apri avviso 1/2021" });
  expect(within(row).getByText(label)).toBeVisible();
});

it.each(["failed", "submitted"])("tracks the selected dispatch through a failed read and stops at %s", async (outcome) => {
  let state = "queued";
  let reads = 0;
  mocks.api.mockImplementation(async (_token, path) => {
    if (path.includes("candidates?")) return { items: [{ ...candidate, message_id: message.id, communication_state: state }], total: 1 };
    if (path !== "/messages/message") return [];
    if (++reads === 2) throw new Error("Temporaneamente non disponibile");
    return { ...message, state };
  });
  vi.useFakeTimers();
  try {
    await act(async () => { render(<CommunicationsAccess channel="pec" />); });
    const currentRow = screen.getByRole("row", { name: "Apri avviso 1/2021" });
    await act(async () => fireEvent.click(currentRow));
    const tick = () => act(() => vi.advanceTimersByTimeAsync(3000));
    await tick();
    await tick();
    expect(currentRow).toHaveTextContent("In coda");
    state = "sending";
    await tick();
    expect(currentRow).toHaveTextContent("Invio in corso");
    state = outcome;
    await tick();
    expect(currentRow).toHaveTextContent(outcome === "failed" ? "Invio fallito" : "PEC già inviata");
    const finalReads = reads;
    await tick();
    expect(reads).toBe(finalReads);
  } finally { cleanup(); vi.useRealTimers(); }
});

it("refreshes another row without replacing the open message and ignores an obsolete response", async () => {
  vi.useFakeTimers();
  let state = "sending";
  let finish!: (value: typeof message) => void;
  let signal!: AbortSignal;
  const other = { ...candidate, id: "other", notice_number: "2/2021", message_id: "other-message", communication_state: "draft" };
  mocks.api.mockImplementation(async (_token, path, _data, _method, incoming) => {
    if (path.includes("candidates?")) return { items: [{ ...candidate, message_id: message.id, communication_state: state }, other], total: 2 };
    if (path === "/messages/other-message") return { ...message, id: "other-message" };
    if (path !== "/messages/message") return [];
    if (state === "sending") {
      signal = incoming;
      return new Promise(resolve => { finish = resolve; });
    }
    return { ...message, state };
  });
  try {
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<CommunicationsAccess channel="pec" />); });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(mocks.api.mock.calls.filter(([, path]) => path === "/messages/message")).toHaveLength(1);
    view.unmount();
    expect(signal.aborted).toBe(true);
    const calls = mocks.api.mock.calls.length;
    await act(async () => finish({ ...message, state: "failed" }));
    expect(mocks.api).toHaveBeenCalledTimes(calls);
    await act(async () => { render(<CommunicationsAccess channel="pec" />); });
    await act(async () => fireEvent.click(screen.getByRole("row", { name: "Apri avviso 2/2021" })));
    state = "submitted";
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByText("Composer other-message")).toBeVisible();
    expect(screen.getByRole("row", { name: "Apri avviso 1/2021" })).toHaveTextContent("PEC già inviata");
  } finally { cleanup(); vi.useRealTimers(); }
});

it("prefers the PEC version with interest and shows the other version's reserved state in comparison", async () => {
  const versions = [{ ...candidate, interest_variant: "Senza interessi", communication_state: "queued" },
    { ...candidate, id: "alternate", interest_variant: "Con interessi", other_pec_state: "queued" }];
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path.includes("candidates?")
    ? { items: path.includes("prefer_interest=false") ? versions : versions.slice(0, 1), total: 26 } : []));
  render(<CommunicationsAccess channel="pec" />);
  const filter = screen.getByLabelText("Versioni dell’avviso PEC");
  expect(filter).toHaveValue("true");
  expect(await screen.findByText("Senza interessi")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Carica altri" }));
  fireEvent.change(filter, { target: { value: "false" } });
  expect(await screen.findByText("Con interessi")).toBeVisible();
  expect(screen.getByText("Altra versione ·")).toHaveTextContent("In coda");
  expect(mocks.api.mock.calls.filter(([, path]) => path.includes("candidates?")).at(-1)?.[1]).toMatch(/page=1.*prefer_interest=false/);
});
