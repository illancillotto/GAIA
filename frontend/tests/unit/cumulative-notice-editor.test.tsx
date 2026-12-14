import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CumulativeNoticeEditor, positionCents } from "@/components/ruolo/solleciti/cumulative-notice-editor";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api", () => ({ request: mocks.request, getApiBaseUrl: () => "/api" }));
vi.mock("@/components/ruolo/solleciti/notice-recipient-picker", () => ({ NoticeRecipientPicker: ({ onSelect }: { onSelect: (value: { id: string; display_name: string }) => void }) => <>
  <button onClick={() => onSelect({ id: "anna", display_name: "Anna" })}>Seleziona Anna</button>
  <button onClick={() => onSelect({ id: "luca", display_name: "Luca" })}>Seleziona Luca</button>
</> }));

const api = "/ruolo/tributi/solleciti/cumulativi";
const mario = { id: "m", number: "M21", name: "Mario", subject_id: "mario", tax_code: "CF-M", years: [2021], positions: [{ anno_tributario: 2021, codice_utenza: "U1", saldo_amount: "10.00", importo_totale_0648: "6.00", importo_totale_0668: "0.00", importo_totale_0985: "3.00", surcharge_amount: "1.50", interest_amount: null, paid_amount: "0.50" }] };
const paolo = { id: "p", number: "P22", name: "Paolo", subject_id: "paolo", tax_code: "CF-P", years: [2022], positions: [{ anno_tributario: 2022, codice_utenza: null, saldo_amount: "22.00" }] };
const draft = { id: "draft", number: "12345", total: "43.55", status: "draft", recipients: [{ item_id: "p1", name: "Anna", qualification: "in qualità di erede" }, { item_id: "p2", name: "Luca", qualification: "in qualità di coobbligato" }] };

beforeEach(() => { mocks.request.mockReset(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("selects notices across accounts and demands one qualification per original for each recipient", async () => {
  mocks.request.mockImplementation((path: string) => {
    if (path === `${api}/avvisi/m`) return Promise.resolve(mario);
    if (path === `${api}/avvisi/p`) return Promise.resolve(paolo);
    if (path.startsWith(`${api}/avvisi?q=`)) return Promise.resolve(path.endsWith("Sconosciuto") ? [] : [mario, paolo]);
    if (path === api) return Promise.resolve(draft);
    if (path.endsWith("/pubblica")) return Promise.resolve({ status: "generated" });
    throw new Error(path);
  });
  const fetcher = vi.fn().mockImplementation((path: string) => Promise.resolve({
    ok: true, headers: new Headers({ "X-Notice-SHA256": path.endsWith("p1") ? "a".repeat(64) : "b".repeat(64) }), blob: async () => new Blob(["preview"]),
  }));
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:test"), revokeObjectURL: vi.fn() }));
  render(<CumulativeNoticeEditor token="test" itemId="m" />);
  expect(screen.getByRole("status")).toHaveTextContent("Caricamento");
  const query = await screen.findByRole("textbox", { name: /Cerca altri avvisi/ });
  expect(screen.getByText("Aggiungi almeno un altro avviso.")).toBeVisible();
  fireEvent.change(query, { target: { value: "Sconosciuto" } });
  fireEvent.click(screen.getByRole("button", { name: "Cerca avvisi" }));
  expect(await screen.findByText("Nessun avviso trovato.")).toBeVisible();
  fireEvent.change(query, { target: { value: "Paolo" } });
  fireEvent.click(screen.getByRole("button", { name: "Cerca avvisi" }));
  expect(await screen.findByRole("button", { name: /M21 · Mario/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /P22 · Paolo/ }));
  expect(await within(await screen.findByRole("list", { name: "Avvisi inclusi" })).findByText("2022")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Rimuovi avviso P22" }));
  expect(within(screen.getByRole("list", { name: "Avvisi inclusi" })).queryByText("2022")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /P22 · Paolo/ }));
  await within(await screen.findByRole("list", { name: "Avvisi inclusi" })).findByText("2022");
  expect(within(screen.getByRole("complementary", { name: "Riepilogo cumulativo" })).getByText(/32,00/)).toBeVisible();
  expect(screen.getByText("Seleziona almeno un destinatario in Utenze.")).toBeVisible();
  for (const name of ["Anna", "Luca"]) {
    fireEvent.click(screen.getByRole("button", { name: `Seleziona ${name}` }));
    const group = screen.getByRole("group", { name });
    fireEvent.change(within(group).getByRole("combobox", { name: /Mario/ }), { target: { value: "heir" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Seleziona Anna" }));
  expect(screen.getAllByRole("group")).toHaveLength(2);
  const prepare = screen.getByRole("button", { name: "Prepara anteprime del cumulativo" });
  expect(prepare).toBeDisabled();
  expect(screen.getByText("Indica tutte le qualifiche prima di proseguire.")).toBeVisible();
  for (const name of ["Anna", "Luca"]) {
    fireEvent.change(within(screen.getByRole("group", { name })).getByRole("combobox", { name: /Paolo/ }), { target: { value: "coobligor" } });
  }
  const flag = screen.getByRole("checkbox", { name: "Includi maggiorazioni e interessi" });
  fireEvent.click(flag);
  expect(screen.getByText(/il pagamento salda comunque le posizioni originali/)).toBeVisible();
  fireEvent.click(flag);
  expect(screen.queryByText(/il pagamento salda comunque/)).toBeNull();
  fireEvent.click(prepare);
  const save = await screen.findByRole("button", { name: "Salva cumulativo e ritira originali" });
  expect(save).toBeDisabled();
  expect(screen.getByText("Anteprime aperte · 0 di 2")).toBeVisible();
  expect(JSON.parse(mocks.request.mock.calls.at(-1)?.[1].body)).toEqual({ sources: ["m", "p"], recipients: ["anna", "luca"].map(subject_id => ({ subject_id, roles: { mario: "heir", paolo: "coobligor" } })), notice_number: null, include_surcharges: true });
  fireEvent.click(screen.getByRole("button", { name: "Anteprima per Anna" }));
  expect(await screen.findByTitle("Anteprima PDF del cumulativo")).toHaveAttribute("src", "blob:test");
  expect(screen.getByText("Anteprime aperte · 1 di 2")).toBeVisible();
  expect(screen.getByRole("button", { name: "Riapri anteprima per Anna" })).toHaveAttribute("aria-pressed", "true");
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Anteprima per Luca" }));
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  expect(await screen.findByRole("status")).toHaveTextContent("Cumulativo 12345 salvato");
  expect(screen.getByRole("link", { name: "PEC" })).toHaveAttribute("href", "/ruolo/tributi/solleciti/pec?q=12345");
});

it("reports failed source lookups and allows the formation and approval of the draft to be retried", async () => {
  mocks.request.mockRejectedValueOnce(new Error("Originale indisponibile"));
  const failed = render(<CumulativeNoticeEditor token="test" itemId="old" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Originale indisponibile");
  failed.unmount();
  mocks.request.mockResolvedValueOnce(mario).mockRejectedValueOnce(new Error("Ricerca non riuscita"))
    .mockResolvedValueOnce([paolo]).mockRejectedValueOnce(new Error("Avviso già ritirato"))
    .mockResolvedValueOnce(paolo).mockRejectedValueOnce(new Error("Posizione già assegnata"))
    .mockResolvedValueOnce(draft).mockRejectedValueOnce(new Error("Importo aggiornato"));
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "La qualifica completa non entra nello spazio del bollettino TD 896" }), { status: 409 }))
    .mockResolvedValueOnce(new Response("<html>502 Bad Gateway</html>", { status: 502 }))
    .mockResolvedValueOnce(new Response("PDF senza impronta"))
    .mockResolvedValue({
    ok: true, headers: new Headers({ "X-Notice-SHA256": "a".repeat(64) }), blob: async () => new Blob(["preview"]),
  });
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:test"), revokeObjectURL: vi.fn() }));
  render(<CumulativeNoticeEditor token="test" itemId="m" />);
  fireEvent.change(await screen.findByRole("textbox", { name: /Cerca altri avvisi/ }), { target: { value: "Paolo" } });
  const search = screen.getByRole("button", { name: "Cerca avvisi" });
  fireEvent.click(search);
  expect(await screen.findByRole("alert")).toHaveTextContent("Ricerca non riuscita");
  fireEvent.click(search);
  const add = await screen.findByRole("button", { name: /P22 · Paolo/ });
  fireEvent.click(add);
  expect(await screen.findByRole("alert")).toHaveTextContent("Avviso già ritirato");
  fireEvent.click(add);
  await within(await screen.findByRole("list", { name: "Avvisi inclusi" })).findByText("2022");
  fireEvent.click(screen.getByRole("button", { name: "Seleziona Luca" }));
  fireEvent.click(screen.getByRole("button", { name: "Rimuovi Luca" }));
  expect(screen.queryByRole("group", { name: "Luca" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Seleziona Anna" }));
  fireEvent.change(screen.getByRole("combobox", { name: /Mario/ }), { target: { value: "heir" } });
  fireEvent.change(screen.getByRole("combobox", { name: /Paolo/ }), { target: { value: "new_holder" } });
  const prepare = screen.getByRole("button", { name: "Prepara anteprime del cumulativo" });
  const manualNumber = screen.getByRole("textbox", { name: "Numero del nuovo avviso" });
  fireEvent.change(manualNumber, { target: { value: "0012345" } });
  fireEvent.click(prepare);
  expect(await screen.findByRole("alert")).toHaveTextContent("Posizione già assegnata");
  fireEvent.click(prepare);
  const preview = await screen.findByRole("button", { name: "Anteprima per Anna" });
  expect(JSON.parse(mocks.request.mock.calls.at(-1)?.[1].body)).toMatchObject({ notice_number: "0012345", recipients: [{ subject_id: "anna", roles: { [paolo.subject_id]: "new_holder" } }] });
  fireEvent.click(preview);
  expect(await screen.findByRole("alert")).toHaveTextContent("La qualifica completa non entra nello spazio del bollettino TD 896");
  fireEvent.click(preview);
  expect(await screen.findByRole("alert")).toHaveTextContent("Anteprima del cumulativo non disponibile");
  fireEvent.click(preview);
  expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile verificare il PDF generato.");
  fireEvent.click(preview);
  await screen.findByTitle("Anteprima PDF del cumulativo");
  fireEvent.click(screen.getByRole("button", { name: "Anteprima per Luca" }));
  const save = screen.getByRole("button", { name: "Salva cumulativo e ritira originali" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("Importo aggiornato");
  fireEvent.click(screen.getByRole("button", { name: "Torna alla selezione" }));
  expect(manualNumber).toHaveValue("0012345");
  fireEvent.change(manualNumber, { target: { value: "" } });
  expect(manualNumber).toHaveValue("");
  expect(within(screen.getByRole("list", { name: "Avvisi inclusi" })).getByText("2022")).toBeVisible();
  const anna = screen.getByRole("group", { name: "Anna" });
  expect(within(anna).getByRole("combobox", { name: /Mario/ })).toHaveValue("heir");
});


it("ignores a failed response for the previous original after navigating away", async () => {
  let rejectOld: (error: Error) => void = () => {};
  mocks.request.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; })).mockResolvedValueOnce(paolo);
  const view = render(<CumulativeNoticeEditor token="test" itemId="old" />);
  view.rerender(<CumulativeNoticeEditor token="test" itemId="p" />);
  await within(await screen.findByRole("list", { name: "Avvisi inclusi" })).findByText("2022");
  rejectOld(new Error("Risposta precedente"));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("links a notice without holder to the chosen anagrafica and reloads it", async () => {
  let linked = false;
  let refusals = 0;
  mocks.request.mockImplementation((path: string, init?: { body?: string }) => {
    if (path === `${api}/avvisi/m`) return linked ? Promise.resolve(mario) : Promise.reject(new Error("L'avviso deve avere un intestatario univoco collegato a Utenze"));
    if (path === `${api}/avvisi/m/intestatario`) {
      if (JSON.parse(init?.body ?? "{}").subject_id === "luca") return Promise.reject(refusals++ ? "rete" : new Error("Le posizioni sono già collegate a un'altra anagrafica"));
      linked = true;
      return Promise.resolve({ subject_id: "anna", linked: ["a1"] });
    }
    throw new Error(path);
  });
  render(<CumulativeNoticeEditor token="test" itemId="m" />);
  const panel = await screen.findByRole("region", { name: "Collega a un'anagrafica" });
  fireEvent.click(within(panel).getByRole("button", { name: "Seleziona Luca" }));
  expect(await within(panel).findByText("Le posizioni sono già collegate a un'altra anagrafica")).toBeVisible();
  fireEvent.click(within(panel).getByRole("button", { name: "Seleziona Luca" }));
  expect(await within(panel).findByText("Collegamento non riuscito.")).toBeVisible();
  fireEvent.click(within(panel).getByRole("button", { name: "Seleziona Anna" }));
  expect(await screen.findByRole("textbox", { name: /Cerca altri avvisi/ })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Collega a un'anagrafica" })).toBeNull();
  const detail = screen.getByLabelText("Dettaglio 2021");
  expect(detail).toHaveTextContent(/0648 manutenzione\s*6,00\s*€.*0985 istituzionale\s*3,00\s*€.*Maggiorazione\s*1,50\s*€.*Pagato\s*-0,50\s*€/);
  expect(detail).not.toHaveTextContent(/0668|Interessi/);
});

it("positionCents leaves out surcharge and interest without going below zero", () => {
  const position = { anno_tributario: 2021, codice_utenza: null, saldo_amount: "150.56", surcharge_amount: "8.52", interest_amount: null };
  expect(positionCents(position, true)).toBe(15056);
  expect(positionCents(position, false)).toBe(14204);
  expect(positionCents({ ...position, saldo_amount: "2.00", interest_amount: "1.00" }, false)).toBe(0);
  expect(positionCents({ anno_tributario: 2021, codice_utenza: null, saldo_amount: "5.00" }, false)).toBe(500);
});
