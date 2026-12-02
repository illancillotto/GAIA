import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initialPosteNoticeFilters, initialNoticeSearch } from "@/lib/ruolo-notice-search";
import { EditNoticePage } from "@/components/ruolo/solleciti/edit-notice";

const mock = vi.hoisted(() => ({ api: vi.fn(), search: vi.fn(), fetch: vi.fn(), subject: vi.fn() }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: () => ({ token: "test-token" }) }));
vi.mock("@/components/ruolo/module-page", () => ({
  RuoloModulePage: ({ title, children }: { title: string; children: React.ReactNode }) => <main><h1>{title}</h1>{children}</main>,
}));
vi.mock("@/lib/api", () => ({
  getApiBaseUrl: () => "/api", request: mock.api, getUtenzeSubjects: mock.search,
}));
vi.mock("@/components/utenze/utenze-create-subject-trigger", () => ({
  UtenzeCreateSubjectTrigger: ({ onCreated }: { onCreated: (subject: unknown) => void }) => (
    <button onClick={() => onCreated(mock.subject())}>Crea destinatario in Utenze</button>
  ),
}));

const path = "/ruolo/tributi/solleciti/items/source/modifica";
const digest = "a".repeat(64);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mock.fetch);
  vi.stubGlobal("URL", Object.assign(URL, {
    createObjectURL: vi.fn(() => "blob:anteprima"),
    revokeObjectURL: vi.fn(),
  }));
  mock.api.mockResolvedValueOnce({ number: "2021-001", name: "Mario Rossi" });
  mock.subject.mockReturnValue({ id: "created", person: { cognome: "Verdi", nome: "Anna", codice_fiscale: "CF2" } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function goodPreview() {
  return new Response(new Blob(["%PDF-1.4"]), { headers: { "X-Notice-SHA256": digest } });
}

it("selects a Utenze record, reviews the coobligor PDF and links to all channels", async () => {
  mock.search.mockResolvedValue({ items: [{ id: "existing", display_name: "Bianchi Luigi", codice_fiscale: "CF1" }] });
  mock.fetch.mockResolvedValue(goodPreview());
  mock.api.mockResolvedValueOnce({ item_id: "copy" });
  render(<EditNoticePage itemId="source" />);

  expect(await screen.findByText(/Mario Rossi/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Genera anteprima" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Cerca il destinatario in Utenze"), { target: { value: "Bianchi" } });
  fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
  fireEvent.click(await screen.findByRole("button", { name: /Bianchi Luigi/ }));
  fireEvent.change(screen.getByLabelText("Qualifica"), { target: { value: "coobligor" } });
  fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
  expect(await screen.findByTitle("Anteprima PDF della copia")).toHaveAttribute("src", "blob:anteprima");
  expect(mock.fetch).toHaveBeenCalledWith(`/api${path}/anteprima`, expect.objectContaining({
    method: "POST", body: JSON.stringify({ subject_id: "existing", role: "coobligor" }),
  }));
  fireEvent.click(screen.getByRole("button", { name: "Salva copia e ritira originale" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Copia salvata"));
  expect(mock.api).toHaveBeenLastCalledWith(path, expect.objectContaining({
    method: "POST", body: JSON.stringify({ subject_id: "existing", role: "coobligor", sha256: digest }),
  }));
  for (const [label, channel] of [["Poste", "poste"], ["PEC", "pec"], ["EMAIL", "email"]]) {
    expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", `/ruolo/tributi/solleciti/${channel}?q=2021-001`);
  }
  fireEvent.click(screen.getByRole("button", { name: "Aggiungi un destinatario" }));
  expect(screen.getByLabelText("Cerca il destinatario in Utenze")).toBeVisible();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:anteprima");
});

it("selects a record created in Utenze and discards a preview on a qualification change", async () => {
  mock.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Recapito incompleto" }), { status: 409 }))
    .mockResolvedValueOnce(goodPreview());
  render(<EditNoticePage itemId="source" />);
  fireEvent.click(await screen.findByRole("button", { name: "Crea destinatario in Utenze" }));
  expect(screen.getByText("Verdi Anna")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Recapito incompleto");
  fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
  await screen.findByTitle("Anteprima PDF della copia");
  expect(mock.fetch).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
    body: JSON.stringify({ subject_id: "created", role: "heir" }),
  }));
  fireEvent.change(screen.getByLabelText("Qualifica"), { target: { value: "coobligor" } });
  expect(screen.queryByRole("button", { name: "Salva copia e ritira originale" })).toBeNull();
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:anteprima"));
});


it("shows source errors and ignores an error from a source that was closed", async () => {
  let reject!: (error: Error) => void;
  mock.api.mockReset().mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
  const closed = render(<EditNoticePage itemId="old" />);
  closed.unmount();
  await act(async () => reject(new Error("Errore dalla pagina chiusa")));
  mock.api.mockRejectedValueOnce(new Error("Avviso non disponibile"));
  render(<EditNoticePage itemId="source" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Avviso non disponibile");
});

it("handles an empty search and a company recipient, and shows the Poste removal status", async () => {
  mock.search.mockRejectedValueOnce(new Error("Utenze non disponibile")).mockRejectedValueOnce(null)
    .mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({
      items: [{ id: "saved-company", display_name: "Impresa", codice_fiscale: null, partita_iva: "12345678901" }],
    });
  mock.subject.mockReturnValue({ id: "company", company: { ragione_sociale: "Nuova Impresa", partita_iva: "12345678910" } });
  mock.fetch.mockResolvedValue(goodPreview());
  mock.api.mockResolvedValueOnce({ item_id: "copy", original_poste_pending: true });
  render(<EditNoticePage itemId="source" />);
  const input = await screen.findByLabelText("Cerca il destinatario in Utenze");
  fireEvent.change(input, { target: { value: "  " } });
  fireEvent.submit(input.closest("form")!);
  expect(mock.search).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "Impresa" } });
  const button = screen.getByRole("button", { name: "Cerca" });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Utenze non disponibile");
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Ricerca in Utenze non riuscita");
  fireEvent.click(button);
  expect(await screen.findByText("Nessun destinatario trovato.")).toBeVisible();
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("button", { name: /Impresa/ }));
  expect(screen.getByText("12345678901")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Cambia destinatario" }));
  fireEvent.click(screen.getByRole("button", { name: "Crea destinatario in Utenze" }));
  expect(screen.getByText("Nuova Impresa")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
  await screen.findByTitle("Anteprima PDF della copia");
  fireEvent.click(screen.getByRole("button", { name: "Salva copia e ritira originale" }));
  expect(await screen.findByText(/rimozione della bozza originale su Poste è in corso/)).toBeVisible();
});

it("requires a verifiable PDF response", async () => {
  mock.fetch.mockRejectedValueOnce(null).mockResolvedValueOnce(new Response("", { status: 500 }))
    .mockResolvedValueOnce(new Response("PDF senza hash"));
  mock.subject.mockReturnValue({ id: "incomplete", source_name_raw: "Anagrafica" });
  render(<EditNoticePage itemId="source" />);
  fireEvent.click(await screen.findByRole("button", { name: "Crea destinatario in Utenze" }));
  expect(screen.getByText("Anagrafica")).toBeVisible();
  const button = screen.getByRole("button", { name: "Genera anteprima" });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Operazione non riuscita");
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Anteprima PDF non disponibile");
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile verificare il PDF generato");
});

it("uses the incoming notice search after hydration and supports a server render", () => {
  vi.stubGlobal("window", undefined);
  expect(initialNoticeSearch(120)).toBe("");
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
  expect(initialPosteNoticeFilters()).toMatchObject({ q: "", year: "2021" });
  window.history.replaceState({}, "", "/?q=2021-001");
  expect(initialPosteNoticeFilters()).toMatchObject({ q: "2021-001", year: "" });
  expect(initialNoticeSearch(4)).toBe("2021");
  window.history.replaceState({}, "", "/");
});

it("marks selected recipients in Utenze and allows switching back to a single copy", async () => {
  mock.api.mockResolvedValueOnce({ id: "source", number: "2021-001", name: "Mario Rossi", tax_code: "CF", subject_id: "mario", years: [2021], positions: [{ anno_tributario: 2021, codice_utenza: "UT-1", saldo_amount: "120.00" }] });
  mock.search.mockResolvedValue({ items: [{ id: "anna", display_name: "Verdi Anna", codice_fiscale: "CF-A" }] });
  render(<EditNoticePage itemId="source" />);
  const cumulative = await screen.findByRole("button", { name: "Avviso cumulativo" });
  fireEvent.click(cumulative);
  expect(cumulative).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByText(/2021 · Utenza UT-1/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Cerca il destinatario in Utenze"), { target: { value: "Verdi" } });
  fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
  const result = within(await screen.findByRole("list", { name: "Risultati Utenze" })).getByRole("button", { name: /Verdi Anna/ });
  fireEvent.click(result);
  expect(result).toBeDisabled();
  expect(result).toHaveTextContent("Selezionato");
  fireEvent.click(screen.getByRole("button", { name: "Rimuovi Verdi Anna" }));
  expect(result).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Copia singola" }));
  expect(screen.getByLabelText("Cerca il destinatario in Utenze")).toBeVisible();
});
