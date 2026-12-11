import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import RuoloMorosiPage from "@/app/ruolo/morosi/page";
import { getModuleSections } from "@/components/layout/navigation";
import { resolvePresenceRouteMeta } from "@/lib/presence";
import type { DebtorDetail, DebtorPage } from "@/types/ruolo-morosi";
import { jsonResponse, noticeFixture } from "./notice-register-fixtures";
import { debtorActFixture, debtorDetailFixture, debtorFixture, debtorPageFixture } from "./ruolo-morosi-fixtures";

const auth = vi.hoisted(() => ({ useSession: vi.fn() }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: auth.useSession }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children, requiredSection }: { children: ReactNode; requiredSection: string }) => <main data-section={requiredSection}>{children}</main> }));

let list: DebtorPage;
let detail: DebtorDetail;
let failing: string | null;
let reads: URL[];

function session(...keys: string[]) {
  return { status: "ready", token: "token", currentUser: { role: "admin", enabled_modules: ["ruolo"] }, grantedSectionKeys: keys };
}

beforeEach(() => {
  list = debtorPageFixture(); detail = debtorDetailFixture(); failing = null; reads = [];
  auth.useSession.mockReturnValue(session("ruolo.tributi.view"));
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, "http://localhost");
    reads.push(url);
    if (failing && url.pathname.endsWith(failing)) return jsonResponse({ detail: "Lettura non riuscita" }, 500);
    if (url.pathname.endsWith("/morosi")) return jsonResponse({ ...list, page: Number(url.searchParams.get("page")) });
    if (url.pathname.endsWith("/morosi/subject-1")) return jsonResponse(detail);
    if (url.pathname.endsWith("/registro-avvisi/doc-1")) return jsonResponse(noticeFixture({ document_number: "2023_0001" }));
    return jsonResponse({ items: [], total: 0, page: 1, page_size: 10 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const lastQuery = () => Object.fromEntries(reads.filter((url) => url.pathname.endsWith("/morosi")).at(-1)!.searchParams);

it("shows totals by situation and what the list leaves out", async () => {
  render(<RuoloMorosiPage />);
  expect(screen.getByRole("status")).toHaveTextContent("Caricamento avvisi morosi...");
  const totals = await screen.findByLabelText("Totali dei filtri");
  expect(totals).toHaveTextContent(/Residuo scaduto5\.000,00\s€26 contribuenti, 40 avvisi\. Rateizzato: 30,50\s€/);
  expect(totals).toHaveTextContent(/Senza atto4\.000,00\s€30 avvisi/);
  expect(totals).toHaveTextContent(/Affidato STEP0,00\s€0 avvisi/);
  expect(screen.getByText(/ultimo aggiornamento 01\/12\/2026|ultimo aggiornamento 1\/12\/2026/)).toBeVisible();
  expect(screen.getByText("Fuori da questo elenco: avvisi scaduti senza contribuente collegato: 2; avvisi con importo non leggibile: 1.")).toBeVisible();
  const row = within(screen.getByRole("table", { name: "Contribuenti morosi" })).getAllByRole("row")[1];
  expect(row).toHaveTextContent("ROSSI MARIO"); expect(row).toHaveTextContent("Deceduto"); expect(row).toHaveTextContent("2018, 2020");
  expect(row).toHaveTextContent(/di cui rateizzato 30,50/); expect(row).toHaveTextContent("Notifica da verificare: 2");
  expect(lastQuery()).toEqual({ year_from: "2018", order: "residuo", page: "1", page_size: "25" });
});

it("applies filters from the first page and keeps them after opening a debtor", async () => {
  render(<RuoloMorosiPage />);
  await screen.findByRole("table", { name: "Contribuenti morosi" });
  fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
  await screen.findByText("Pagina 2 | 26 risultati");
  fireEvent.change(screen.getByLabelText("Cerca contribuente"), { target: { value: " rossi " } });
  fireEvent.change(screen.getByLabelText("Dall'anno"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Situazione"), { target: { value: "senza_atto" } });
  fireEvent.change(screen.getByLabelText("Residuo minimo (€)"), { target: { value: "50" } });
  fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
  fireEvent.click(await screen.findByRole("button", { name: "ROSSI MARIO" }));
  expect(lastQuery()).toEqual({ q: "rossi", situation: "senza_atto", min_amount: "50", order: "residuo", page: "1", page_size: "25" });
  fireEvent.click(screen.getByRole("button", { name: "Torna all'elenco" }));
  expect(await screen.findByLabelText("Cerca contribuente")).toHaveValue("rossi");
  expect(lastQuery()).toMatchObject({ q: "rossi", situation: "senza_atto" });
});

it("opens the debtor, its acts and the register document", async () => {
  render(<RuoloMorosiPage />);
  fireEvent.click(await screen.findByRole("button", { name: "ROSSI MARIO" }));
  expect(screen.getByRole("status")).toHaveTextContent("Caricamento contribuente...");
  const [, ordinary, special] = within(await screen.findByRole("table", { name: "Avvisi aperti" })).getAllByRole("row");
  expect(ordinary).toHaveTextContent(/020180000000011Ruolo ordinario 201831\/0?3\/2020Non pagatoUltimo invio: ORD100,00\s€100,00\s€Notifica da verificare2023_0001/);
  expect(special).toHaveTextContent(/Avviso accorpato 2525———80,00\s€RateizzatoRuolo speciale/);
  expect(screen.getByText("Ruoli speciali, avvisi non scaduti e crediti non entrano nel residuo scaduto.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Apri in Utenze" })).toHaveAttribute("href", "/utenze/subject-1");
  expect(screen.getByText(/^2, ultimo il 0?3\/11\/2023$/)).toBeVisible();
  expect(screen.getByText("PDF: 1 | Cartoline: 1")).toBeVisible();
  expect(screen.getByText("Destinatari: ROSSI MARIO (debitore), ROSSI ANNA (avente causa)")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Apri atto 2023_0001" }));
  expect(await screen.findByRole("heading", { name: "2023_0001" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Operazioni documento" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Torna al contribuente" }));
  expect(await screen.findByRole("heading", { name: "ROSSI MARIO" })).toBeVisible();
});

it("lets an operator with permission work on the act", async () => {
  auth.useSession.mockReturnValue(session("ruolo.tributi.view", "ruolo.tributi.manage_status"));
  render(<RuoloMorosiPage />);
  fireEvent.click(await screen.findByRole("button", { name: "ROSSI MARIO" }));
  fireEvent.click(await screen.findByRole("button", { name: "Apri atto 2023_0001" }));
  expect(await screen.findByRole("region", { name: "Operazioni documento" })).toBeVisible();
});

it("handles missing data without inventing it", async () => {
  list = debtorPageFixture({ items: [debtorFixture({ display_name: null, tax_code: null, deceased: false, installment_residual: "0.00" })], unassigned: 0, unreadable: 0, synced_at: null });
  detail = debtorDetailFixture({ display_name: null, tax_code: null, deceased: false, installment_residual: "0.00", notices: [debtorDetailFixture().notices[0]],
    acts: [debtorActFixture({ dispatches: 0, last_sent_at: null, notification_state: "perfezionata", notified_on: "2023-11-20", recipients: [{ name: null, tax_code: null, role: null }] }),
      debtorActFixture({ id: "doc-2", document_number: "2023_0002", recipients: [] })] });
  render(<RuoloMorosiPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Nominativo non disponibile" }));
  expect(await screen.findByText(/^Perfezionata il 20\/11\/2023$/)).toBeVisible();
  expect(screen.getByText("Nessuno registrato")).toBeVisible();
  expect(screen.getByText("Destinatari: senza nome (ruolo non indicato)")).toBeVisible();
  expect(screen.queryByText("Deceduto")).toBeNull();
  expect(screen.queryByText(/non entrano nel residuo/)).toBeNull();
});

it("reports empty results and read errors", async () => {
  list = debtorPageFixture({ items: [], total: 0, unassigned: 0 });
  render(<RuoloMorosiPage />);
  expect(await screen.findByText("Nessun contribuente per i filtri selezionati.")).toBeVisible();
  cleanup();
  failing = "/morosi";
  render(<RuoloMorosiPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Lettura non riuscita");
  cleanup();
  failing = "/morosi/subject-1"; list = debtorPageFixture();
  render(<RuoloMorosiPage />);
  fireEvent.click(await screen.findByRole("button", { name: "ROSSI MARIO" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Lettura non riuscita");
  cleanup();
  failing = null; detail = debtorDetailFixture({ acts: [] });
  render(<RuoloMorosiPage />);
  fireEvent.click(await screen.findByRole("button", { name: "ROSSI MARIO" }));
  expect(await screen.findByText("Nessun atto nel registro per questo contribuente.")).toBeVisible();
});

it("stays closed without permission and is reachable from the menu", () => {
  auth.useSession.mockReturnValue({ status: "loading", token: null, grantedSectionKeys: [] });
  const view = render(<RuoloMorosiPage />);
  expect(screen.getByRole("main")).toHaveAttribute("data-section", "ruolo.tributi.view");
  expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso...");
  auth.useSession.mockReturnValue(session());
  view.rerender(<RuoloMorosiPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("Accesso non autorizzato.");
  expect(reads).toEqual([]);
  expect(JSON.stringify(getModuleSections({ currentModuleKey: "ruolo" }))).toContain('"href":"/ruolo/morosi"');
  expect(resolvePresenceRouteMeta("/ruolo/morosi")).toEqual({ moduleKey: "ruolo", routeLabel: "Ruolo / Avvisi morosi" });
});
