import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import WhiteRefuelsPage from "@/app/operazioni/mezzi/rifornimenti-white/page";

const mocks = vi.hoisted(() => ({
  getWhiteRefuelEvents: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => mocks);

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb?: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p>{breadcrumb}</p>
      {children()}
    </section>
  ),
}));

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

function fmt(value: string): string {
  return new Date(value).toLocaleString("it-IT", DATE_OPTIONS);
}

function makeItem(overrides: Record<string, unknown>) {
  return {
    id: "ev",
    wc_id: 0,
    vehicle_id: null,
    wc_operator_id: null,
    matched_fuel_log_id: null,
    matched_fuel_card_id: null,
    vehicle_code: null,
    operator_name: null,
    fueled_at: "2026-03-01T08:00:00Z",
    odometer_km: null,
    source_issue: null,
    matched_at: null,
    wc_synced_at: null,
    created_at: "2026-03-01T08:00:00Z",
    updated_at: "2026-03-01T08:00:00Z",
    vehicle_display_name: null,
    operator_display_name: null,
    fuel_card_code: null,
    ...overrides,
  };
}

const ITEMS = [
  makeItem({
    id: "a",
    wc_id: 101,
    matched_fuel_log_id: "log-1",
    vehicle_display_name: "Panda AB123CD",
    vehicle_code: "V-1",
    operator_display_name: "Mario Rossi",
    operator_name: "mrossi",
    fuel_card_code: "C-77",
    odometer_km: "12345",
    matched_at: "2026-03-02T09:30:00Z",
    wc_synced_at: "2026-03-03T10:15:00Z",
  }),
  makeItem({
    id: "b",
    wc_id: 102,
    vehicle_code: "V-2",
    operator_name: "lbianchi",
    fueled_at: "not-a-date",
    odometer_km: "0",
    source_issue: "ANOMALIA_KM contachilometri a zero",
  }),
  makeItem({ id: "c", wc_id: 103, odometer_km: "0.000", source_issue: "ANOMALIA_KM" }),
  makeItem({ id: "d", wc_id: 104, odometer_km: "abc", source_issue: "Prezzo assente" }),
  makeItem({ id: "e", wc_id: 105, odometer_km: "88", source_issue: "ANOMALIA_KM salto" }),
  makeItem({ id: "f", wc_id: 106 }),
];

function cardOf(text: string): HTMLElement {
  const title = screen.getByText(text);
  return title.closest(".shadow-panel") as HTMLElement;
}

function metricValue(label: string): string | null {
  const card = Array.from(document.querySelectorAll(".metric-card")).find(
    (node) => node.firstElementChild?.textContent === label,
  );
  return card?.children[1].textContent ?? null;
}

describe("WhiteRefuelsPage (R800 characterization)", () => {
  beforeEach(() => {
    mocks.getWhiteRefuelEvents.mockReset();
  });

  test("renders the module shell, the loading state and the requested params", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    mocks.getWhiteRefuelEvents.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<WhiteRefuelsPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Eventi rifornimenti White" })).toBeTruthy();
    expect(screen.getByText("Mezzi")).toBeTruthy();
    expect(screen.getByText("Caricamento eventi White in corso.")).toBeTruthy();
    expect(mocks.getWhiteRefuelEvents).toHaveBeenCalledWith({ page_size: "50", matched: "false" });
    expect(screen.getByRole("link", { name: "Torna ai mezzi" }).getAttribute("href")).toBe("/operazioni/mezzi");

    resolve({ items: [], total: 0 });
    expect(await screen.findByText("Nessun evento trovato")).toBeTruthy();
    expect(screen.getByText("Non risultano eventi WhiteCompany con i filtri correnti.")).toBeTruthy();
  });

  test("falls back to empty items and zero total when the payload omits them", async () => {
    mocks.getWhiteRefuelEvents.mockResolvedValue({});
    render(<WhiteRefuelsPage />);

    expect(await screen.findByText("Nessun evento trovato")).toBeTruthy();
    expect(metricValue("Eventi mostrati")).toBe("0");
    expect(metricValue("Da riconciliare")).toBe("0");
  });

  test("renders cards, metrics and per-item formatting", async () => {
    mocks.getWhiteRefuelEvents.mockResolvedValue({ items: ITEMS, total: 42 });
    render(<WhiteRefuelsPage />);

    await screen.findByText("Panda AB123CD · Mario Rossi");

    expect(metricValue("Eventi mostrati")).toBe("42");
    expect(metricValue("Da riconciliare")).toBe("5");
    expect(metricValue("Con carta risolta")).toBe("1");
    expect(metricValue("Con note provider")).toBe("4");
    expect(
      screen.getByText("Stai guardando gli eventi ancora da riconciliare con l’import Excel delle transazioni flotte."),
    ).toBeTruthy();

    const cases: Array<{
      title: string;
      status: string;
      tone: string;
      meta: string;
      synced: string;
      operator: string;
      card: string;
      log: string;
      issue: string | null;
      odoTitle: string | null;
      odoClass: string | null;
    }> = [
      {
        title: "Panda AB123CD · Mario Rossi",
        status: "Riconciliato",
        tone: "bg-emerald-50 text-emerald-700",
        meta: `White #101 · ${fmt("2026-03-01T08:00:00Z")} · ${(12345).toLocaleString("it-IT")} km · Carta C-77`,
        synced: fmt("2026-03-03T10:15:00Z"),
        operator: "Mario Rossi",
        card: "C-77",
        log: `Creato ${fmt("2026-03-02T09:30:00Z")}`,
        issue: null,
        odoTitle: null,
        odoClass: null,
      },
      {
        title: "V-2 · lbianchi",
        status: "Da riconciliare",
        tone: "bg-amber-50 text-amber-700",
        meta: "White #102 · not-a-date · 0000 km",
        synced: "—",
        operator: "lbianchi",
        card: "Da Excel transazioni flotte",
        log: "Non ancora creato",
        issue: "ANOMALIA_KM contachilometri a zero",
        odoTitle: "ANOMALIA_KM contachilometri a zero",
        odoClass: "underline decoration-dotted underline-offset-2",
      },
      {
        title: "Mezzo non risolto · Operatore non risolto",
        status: "Da riconciliare",
        tone: "bg-amber-50 text-amber-700",
        meta: `White #103 · ${fmt("2026-03-01T08:00:00Z")} · 0000 km`,
        synced: "—",
        operator: "—",
        card: "Da Excel transazioni flotte",
        log: "Non ancora creato",
        issue: "ANOMALIA_KM",
        odoTitle: "ANOMALIA_KM",
        odoClass: "underline decoration-dotted underline-offset-2",
      },
      {
        title: "Mezzo non risolto · Operatore non risolto",
        status: "Da riconciliare",
        tone: "bg-amber-50 text-amber-700",
        meta: `White #104 · ${fmt("2026-03-01T08:00:00Z")} · abc`,
        synced: "—",
        operator: "—",
        card: "Da Excel transazioni flotte",
        log: "Non ancora creato",
        issue: "Prezzo assente",
        odoTitle: null,
        odoClass: null,
      },
      {
        title: "Mezzo non risolto · Operatore non risolto",
        status: "Da riconciliare",
        tone: "bg-amber-50 text-amber-700",
        meta: `White #105 · ${fmt("2026-03-01T08:00:00Z")} · 88 km`,
        synced: "—",
        operator: "—",
        card: "Da Excel transazioni flotte",
        log: "Non ancora creato",
        issue: "ANOMALIA_KM salto",
        odoTitle: "ANOMALIA_KM salto",
        odoClass: "underline decoration-dotted underline-offset-2",
      },
      {
        title: "Mezzo non risolto · Operatore non risolto",
        status: "Da riconciliare",
        tone: "bg-amber-50 text-amber-700",
        meta: `White #106 · ${fmt("2026-03-01T08:00:00Z")} · —`,
        synced: "—",
        operator: "—",
        card: "Da Excel transazioni flotte",
        log: "Non ancora creato",
        issue: null,
        odoTitle: null,
        odoClass: null,
      },
    ];

    const cards = Array.from(document.querySelectorAll<HTMLElement>(".space-y-3 > .shadow-panel"));
    expect(cards).toHaveLength(cases.length);
    cases.forEach((expected, index) => {
      const card = cards[index];
      const scope = within(card);
      expect(scope.getByText("WhiteCompany")).toBeTruthy();
      const badge = scope.getByText(expected.status);
      expect(badge.className).toContain(expected.tone);
      expect(scope.getByText(expected.title).tagName).toBe("P");
      const meta = card.querySelector("p.text-xs") as HTMLElement;
      expect(meta.textContent).toBe(expected.meta);
      const odo = meta.children[2].lastElementChild as HTMLElement;
      expect(odo.getAttribute("title")).toBe(expected.odoTitle);
      expect(odo.getAttribute("class")).toBe(expected.odoClass);
      expect(scope.getByText("Sync White").nextElementSibling?.textContent).toBe(expected.synced);
      expect(scope.getByText("Operatore White").nextElementSibling?.textContent).toBe(expected.operator);
      expect(scope.getByText("Carta matchata").nextElementSibling?.textContent).toBe(expected.card);
      expect(scope.getByText("Fuel log GAIA").nextElementSibling?.textContent).toBe(expected.log);
      const issueBox = card.querySelector(".border-amber-200");
      expect(issueBox?.textContent ?? null).toBe(expected.issue);
    });
    expect(cardOf("Panda AB123CD · Mario Rossi")).toBe(cards[0]);
  });

  test("switches filter, trims search and refreshes", async () => {
    mocks.getWhiteRefuelEvents.mockResolvedValue({ items: [], total: 0 });
    render(<WhiteRefuelsPage />);
    await screen.findByText("Nessun evento trovato");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "true" } });
    await waitFor(() =>
      expect(mocks.getWhiteRefuelEvents).toHaveBeenLastCalledWith({ page_size: "50", matched: "true" }),
    );
    expect(screen.getByText("Stai guardando solo gli eventi già riconciliati con un fuel log GAIA.")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Cerca per mezzo, operatore o id White"), {
      target: { value: "  AB123  " },
    });
    await waitFor(() =>
      expect(mocks.getWhiteRefuelEvents).toHaveBeenLastCalledWith({ page_size: "50", matched: "true", search: "AB123" }),
    );

    fireEvent.change(screen.getByPlaceholderText("Cerca per mezzo, operatore o id White"), {
      target: { value: "   " },
    });
    await waitFor(() =>
      expect(mocks.getWhiteRefuelEvents).toHaveBeenLastCalledWith({ page_size: "50", matched: "true" }),
    );

    const callsBefore = mocks.getWhiteRefuelEvents.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna elenco" }));
    await waitFor(() => expect(mocks.getWhiteRefuelEvents.mock.calls.length).toBe(callsBefore + 1));
  });

  test.each([
    { rejection: new Error("Servizio White non disponibile"), message: "Servizio White non disponibile" },
    { rejection: "boom", message: "Errore nel caricamento eventi White" },
  ])("shows the load error notice ($message)", async ({ rejection, message }) => {
    mocks.getWhiteRefuelEvents.mockRejectedValue(rejection);
    render(<WhiteRefuelsPage />);

    expect(await screen.findByText("Caricamento non riuscito")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText("Filtro corrente")).toBeNull();
    expect(screen.getByText("Nessun evento trovato")).toBeTruthy();
  });

  test("clears a previous load error after a successful refresh", async () => {
    mocks.getWhiteRefuelEvents.mockRejectedValueOnce(new Error("down")).mockResolvedValue({ items: [], total: 0 });
    render(<WhiteRefuelsPage />);
    expect(await screen.findByText("down")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna elenco" }));
    expect(await screen.findByText("Filtro corrente")).toBeTruthy();
    expect(screen.queryByText("Caricamento non riuscito")).toBeNull();
  });
});
