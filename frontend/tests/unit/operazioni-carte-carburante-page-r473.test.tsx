import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CarteCarburantePage from "@/app/operazioni/carte-carburante/page";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  getFuelCards: vi.fn(),
  getOperators: vi.fn(),
  modalProps: [] as { open: boolean }[],
  wizardProps: [] as { open: boolean; operators: unknown[] }[],
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getFuelCards: mocks.getFuelCards,
  getOperators: mocks.getOperators,
}));

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children()}
    </section>
  ),
}));

vi.mock("@/components/operazioni/import-fuel-cards-modal", () => ({
  ImportFuelCardsModal: ({ open, onClose }: { open: boolean; onClose: (didImport: boolean) => void }) => {
    mocks.modalProps.push({ open });
    return (
      <div data-testid="import-modal" data-open={String(open)}>
        <button type="button" onClick={() => onClose(true)}>
          modal-close-imported
        </button>
        <button type="button" onClick={() => onClose(false)}>
          modal-close-cancel
        </button>
      </div>
    );
  },
}));

vi.mock("@/components/operazioni/fuel-cards-unmatched-wizard", () => ({
  FuelCardsUnmatchedWizard: ({
    open,
    operators,
    onClose,
  }: {
    open: boolean;
    operators: unknown[];
    onClose: (didUpdate: boolean) => void;
  }) => {
    mocks.wizardProps.push({ open, operators });
    return (
      <div data-testid="unmatched-wizard" data-open={String(open)} data-operators={operators.length}>
        <button type="button" onClick={() => onClose(true)}>
          wizard-close-updated
        </button>
        <button type="button" onClick={() => onClose(false)}>
          wizard-close-cancel
        </button>
      </div>
    );
  },
}));

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function card(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    codice: null,
    driver: null,
    sigla: null,
    is_blocked: false,
    pan: "1234 5678",
    card_number_emissione: null,
    expires_at: null,
    prodotti: null,
    cod: null,
    current_wc_operator_id: null,
    ...overrides,
  };
}

function operator(overrides: Record<string, unknown> = {}) {
  return {
    id: "op1",
    first_name: null,
    last_name: null,
    email: null,
    username: null,
    role: null,
    enabled: true,
    ...overrides,
  };
}

const OPERATORS = [
  operator({ id: "op-rossi", first_name: "Mario", last_name: "Rossi" }),
  operator({ id: "op-bianchi", first_name: null, last_name: "Bianchi" }),
  operator({ id: "op-email", email: "zeta@example.test" }),
  operator({ id: "op-user", username: "anna.user" }),
  operator({ id: "op-anon" }),
];

const CARDS = [
  card({
    id: "c-blocked",
    codice: "K1",
    driver: "Luigi",
    sigla: "SIG",
    is_blocked: true,
    pan: "70 01",
    card_number_emissione: "N-9",
    expires_at: "2027-03-15T00:00:00Z",
    prodotti: "Gasolio",
    cod: "C77",
    current_wc_operator_id: "op-rossi",
  }),
  card({ id: "c-free", pan: "9988 7766 5544", expires_at: "non-una-data" }),
  card({ id: "c-assigned", pan: "ab cd ef", current_wc_operator_id: "op-email" }),
  card({ id: "c-orphan", pan: "1111 2222", current_wc_operator_id: "op-missing" }),
];

function desktopGrid(container: HTMLElement): HTMLElement {
  return container.querySelector(".hidden.gap-5.lg\\:grid") as HTMLElement;
}

function mobileList(container: HTMLElement): HTMLElement {
  return container.querySelector(".space-y-3.lg\\:hidden") as HTMLElement;
}

function metricValue(label: string): string {
  const labels = screen.getAllByText(label).filter((node) => node.tagName === "P" && node.classList.contains("mb-1.5"));
  return labels[0].nextElementSibling?.textContent ?? "";
}

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.modalProps.length = 0;
  mocks.wizardProps.length = 0;
  mocks.getFuelCards.mockReset().mockImplementation(async (params: Record<string, string>) => {
    mocks.calls.push(`cards:${JSON.stringify(params)}`);
    return { items: CARDS, total: 42 };
  });
  mocks.getOperators.mockReset().mockImplementation(async (params: Record<string, string>) => {
    mocks.calls.push(`operators:${JSON.stringify(params)}`);
    return { items: OPERATORS };
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("CarteCarburantePage (R473 characterization)", () => {
  test("renders module shell, loading state and requests cards before operators", async () => {
    const cardsRequest = deferred<unknown>();
    mocks.getFuelCards.mockImplementationOnce((params: Record<string, string>) => {
      mocks.calls.push(`cards:${JSON.stringify(params)}`);
      return cardsRequest.promise;
    });
    render(<CarteCarburantePage />);

    expect(screen.getByRole("heading", { level: 1, name: "Carte carburante" })).toBeInTheDocument();
    expect(
      screen.getByText("Registro carte carburante, stato blocco, assegnazioni e storico passaggi tramite import Excel."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Lista");
    expect(screen.getByText("Caricamento carte in corso.")).toBeInTheDocument();
    expect(screen.getByText("Carburante e assegnazioni")).toBeInTheDocument();
    expect(
      screen.getByText("Carte carburante: anagrafica PAN, stato blocco e passaggi tra operatori tracciati nel tempo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Sintesi")).toBeInTheDocument();
    expect(screen.getByText("0 assegnate, 0 non assegnate, 0 bloccate.")).toBeInTheDocument();
    expect(mocks.calls).toEqual(['cards:{"page_size":"50"}', 'operators:{"page_size":"100"}']);

    await act(async () => {
      cardsRequest.resolve({ items: [], total: 0 });
    });
    expect(await screen.findByText("Nessuna carta trovata")).toBeInTheDocument();
    expect(
      screen.getByText("Non risultano carte con i filtri correnti. Usa l'import Excel per popolare il registro."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Caricamento carte in corso.")).not.toBeInTheDocument();
    expect(screen.getByTestId("import-modal")).toHaveAttribute("data-open", "false");
    expect(screen.getByTestId("unmatched-wizard")).toHaveAttribute("data-open", "false");
    expect(screen.getByTestId("unmatched-wizard")).toHaveAttribute("data-operators", "5");
  });

  test("renders metrics, summary and the desktop/mobile card registers", async () => {
    const { container } = render(<CarteCarburantePage />);
    await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.");

    expect(metricValue("Carte")).toBe("42");
    expect(metricValue("Assegnate")).toBe("3");
    expect(metricValue("Non assegnate")).toBe("1");
    expect(metricValue("Bloccate")).toBe("1");
    expect(screen.getByText("con driver matchato")).toBeInTheDocument();
    expect(screen.getByText("Registro carte")).toBeInTheDocument();

    const desktop = desktopGrid(container);
    const mobile = mobileList(container);
    expect(desktop.children).toHaveLength(4);
    expect(mobile.children).toHaveLength(4);

    const [blockedD, freeD, assignedD, orphanD] = Array.from(desktop.children) as HTMLElement[];
    const expiry = new Date("2027-03-15T00:00:00Z").toLocaleDateString("it-IT");
    expect(blockedD).toHaveTextContent("7001");
    expect(blockedD).toHaveTextContent("PAN 70 01");
    expect(blockedD).toHaveTextContent(`Codice K1 · SIG · COD C77 · Scadenza ${expiry} · Match: Rossi Mario`);
    expect(blockedD).toHaveTextContent("Driver: Luigi");
    expect(within(blockedD).getAllByText("Bloccata")).toHaveLength(2);
    expect(blockedD).toHaveTextContent("Prodotti: Gasolio");
    expect(blockedD).toHaveTextContent("N. Carta/Emissione: N-9");
    expect(blockedD.firstElementChild).toHaveClass("from-rose-50");
    expect(within(blockedD).getAllByText("Bloccata")[0]).toHaveClass("bg-rose-50", "text-rose-700");

    expect(freeD).toHaveTextContent("9944");
    expect(freeD).toHaveTextContent("Scadenza non-una-data");
    expect(freeD).toHaveTextContent("Driver non indicato");
    expect(within(freeD).getByText("Non assegnata")).toHaveClass("bg-amber-50");
    expect(freeD.firstElementChild).toHaveClass("from-amber-50");
    expect(freeD).toHaveTextContent("Prodotti: —");
    expect(freeD).toHaveTextContent("N. Carta/Emissione: —");

    expect(assignedD).toHaveTextContent("ABEF");
    expect(assignedD).toHaveTextContent("Match: zeta@example.test");
    expect(within(assignedD).getByText("Assegnata")).toHaveClass("bg-emerald-50");
    expect(assignedD.firstElementChild).toHaveClass("from-emerald-50");

    expect(orphanD.querySelector(".h-14.w-14")).toHaveTextContent(/^1122$/);
    expect(within(orphanD).getByText("—", { selector: "p.mt-1" })).toBeInTheDocument();

    const [blockedM, freeM, assignedM, orphanM] = Array.from(mobile.children) as HTMLElement[];
    expect(blockedM).toHaveTextContent("Codice K1");
    expect(blockedM).toHaveTextContent(`Codice K1 · SIG · COD C77 · Scadenza ${expiry} · Match: Rossi Mario`);
    expect(blockedM).toHaveTextContent("Driver: Luigi");
    expect(within(blockedM).getByText("Bloccata")).toHaveClass("bg-rose-50");
    expect(freeM).toHaveTextContent("Carta carburante");
    expect(freeM).toHaveTextContent("Driver non indicato");
    expect(freeM.firstElementChild).toHaveClass("from-amber-50");
    expect(assignedM).toHaveTextContent("Match: zeta@example.test");
    expect(orphanM).toHaveTextContent("PAN 1111 2222");
    expect(within(orphanM).getByText("—")).toBeInTheDocument();
  });

  test("short PAN initials and four-character PAN keep the whole value upper-cased", async () => {
    mocks.getFuelCards.mockImplementation(async () => ({
      items: [card({ id: "short", pan: " ab c " }), card({ id: "four", pan: "wx yz" })],
    }));
    const { container } = render(<CarteCarburantePage />);
    await screen.findByText("0 assegnate, 2 non assegnate, 0 bloccate.");
    const [shortCard, fourCard] = Array.from(desktopGrid(container).children) as HTMLElement[];
    expect(shortCard.querySelector(".h-14.w-14")).toHaveTextContent(/^ABC$/);
    expect(fourCard.querySelector(".h-14.w-14")).toHaveTextContent(/^WXYZ$/);
    expect(metricValue("Carte")).toBe("2");
  });

  test("missing items fall back to empty lists and zero total", async () => {
    mocks.getFuelCards.mockImplementation(async () => ({}));
    mocks.getOperators.mockImplementation(async () => ({}));
    render(<CarteCarburantePage />);
    expect(await screen.findByText("Nessuna carta trovata")).toBeInTheDocument();
    expect(metricValue("Carte")).toBe("0");
    const operatorSelect = screen.getByRole("combobox", { name: "Operatore (match WC)" });
    expect(within(operatorSelect).getAllByRole("option").map((o) => o.textContent)).toEqual(["Tutti gli operatori"]);
  });

  test("operator options are sorted by label with fallbacks", async () => {
    render(<CarteCarburantePage />);
    await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.");
    const operatorSelect = screen.getByRole("combobox", { name: "Operatore (match WC)" });
    const options = within(operatorSelect).getAllByRole("option") as HTMLOptionElement[];
    expect(options.map((o) => [o.value, o.textContent])).toEqual([
      ["", "Tutti gli operatori"],
      ["op-user", "anna.user"],
      ["op-bianchi", "Bianchi"],
      ["op-anon", "Operatore"],
      ["op-rossi", "Rossi Mario"],
      ["op-email", "zeta@example.test"],
    ]);
    const assignedSelect = screen.getByRole("combobox", { name: "Assegnazione" });
    expect(within(assignedSelect).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Tutte",
      "Solo assegnate",
      "Solo non assegnate",
    ]);
    const blockedSelect = screen.getByRole("combobox", { name: "Filtro stato" });
    expect(within(blockedSelect).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Tutte (blocco)",
      "Solo bloccate",
      "Solo non bloccate",
    ]);
  });

  test("filters are forwarded to the API and the operator filter is applied client side", async () => {
    const { container } = render(<CarteCarburantePage />);
    await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.");

    mocks.calls.length = 0;
    fireEvent.change(screen.getByPlaceholderText("Cerca per PAN, codice, sigla, COD o driver"), {
      target: { value: "  K1  " },
    });
    await waitFor(() =>
      expect(mocks.calls).toEqual(['cards:{"page_size":"50","search":"K1"}', 'operators:{"page_size":"100"}']),
    );

    mocks.calls.length = 0;
    fireEvent.change(screen.getByRole("combobox", { name: "Filtro stato" }), { target: { value: "true" } });
    await waitFor(() =>
      expect(mocks.calls).toEqual([
        'cards:{"page_size":"50","search":"K1","blocked":"true"}',
        'operators:{"page_size":"100"}',
      ]),
    );

    mocks.calls.length = 0;
    fireEvent.change(screen.getByRole("combobox", { name: "Assegnazione" }), { target: { value: "false" } });
    await waitFor(() =>
      expect(mocks.calls).toEqual([
        'cards:{"page_size":"50","search":"K1","blocked":"true","assigned":"false"}',
        'operators:{"page_size":"100"}',
      ]),
    );

    mocks.calls.length = 0;
    fireEvent.change(screen.getByPlaceholderText("Cerca per PAN, codice, sigla, COD o driver"), {
      target: { value: "   " },
    });
    await waitFor(() =>
      expect(mocks.calls).toEqual([
        'cards:{"page_size":"50","blocked":"true","assigned":"false"}',
        'operators:{"page_size":"100"}',
      ]),
    );

    mocks.calls.length = 0;
    fireEvent.change(screen.getByRole("combobox", { name: "Operatore (match WC)" }), {
      target: { value: "op-email" },
    });
    await waitFor(() => expect(desktopGrid(container).children).toHaveLength(1));
    expect(mocks.calls).toEqual([
      'cards:{"page_size":"50","blocked":"true","assigned":"false"}',
      'operators:{"page_size":"100"}',
    ]);
    expect(desktopGrid(container)).toHaveTextContent("PAN ab cd ef");
    expect(screen.getByText("1 assegnate, 0 non assegnate, 0 bloccate.")).toBeInTheDocument();
    expect(metricValue("Carte")).toBe("42");
  });

  test("load errors show the danger notice with Error message or fallback, and recover on success", async () => {
    mocks.getFuelCards.mockImplementationOnce(async () => {
      throw new Error("Servizio carte offline");
    });
    render(<CarteCarburantePage />);
    expect(await screen.findByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Servizio carte offline")).toBeInTheDocument();
    expect(screen.getByText("Caricamento non riuscito").closest(".rounded-2xl")).toHaveClass("bg-red-50");
    expect(screen.queryByText("Sintesi")).not.toBeInTheDocument();
    expect(screen.getByText("Nessuna carta trovata")).toBeInTheDocument();

    mocks.getOperators.mockImplementationOnce(async () => {
      throw "string failure";
    });
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByText("Errore nel caricamento carte carburante")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento non riuscito")).not.toBeInTheDocument();
  });

  test("refresh reloads without showing the loading state", async () => {
    const { container } = render(<CarteCarburantePage />);
    await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.");
    mocks.calls.length = 0;
    const pending = deferred<unknown>();
    mocks.getFuelCards.mockImplementationOnce((params: Record<string, string>) => {
      mocks.calls.push(`cards:${JSON.stringify(params)}`);
      return pending.promise;
    });
    const refresh = screen.getByRole("button", { name: "Aggiorna" });
    expect(refresh).toHaveAttribute("type", "button");
    expect(refresh).toHaveClass("btn-secondary");
    fireEvent.click(refresh);
    expect(mocks.calls).toEqual(['cards:{"page_size":"50"}', 'operators:{"page_size":"100"}']);
    expect(screen.queryByText("Caricamento carte in corso.")).not.toBeInTheDocument();
    expect(desktopGrid(container).children).toHaveLength(4);
    await act(async () => {
      pending.resolve({ items: [CARDS[1]], total: 1 });
    });
    await waitFor(() => expect(desktopGrid(container).children).toHaveLength(1));
  });

  test("import modal opens, and closing reloads with loading state only after an import", async () => {
    render(<CarteCarburantePage />);
    await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.");
    const importButton = screen.getByRole("button", { name: "Importa Excel carte" });
    expect(importButton).toHaveClass("btn-primary");
    fireEvent.click(importButton);
    expect(screen.getByTestId("import-modal")).toHaveAttribute("data-open", "true");

    mocks.calls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "modal-close-cancel" }));
    expect(screen.getByTestId("import-modal")).toHaveAttribute("data-open", "false");
    expect(mocks.calls).toEqual([]);

    fireEvent.click(importButton);
    const pending = deferred<unknown>();
    mocks.getFuelCards.mockImplementationOnce((params: Record<string, string>) => {
      mocks.calls.push(`cards:${JSON.stringify(params)}`);
      return pending.promise;
    });
    fireEvent.click(screen.getByRole("button", { name: "modal-close-imported" }));
    expect(screen.getByTestId("import-modal")).toHaveAttribute("data-open", "false");
    expect(mocks.calls).toEqual(['cards:{"page_size":"50"}', 'operators:{"page_size":"100"}']);
    expect(await screen.findByText("Caricamento carte in corso.")).toBeInTheDocument();
    await act(async () => {
      pending.resolve({ items: [], total: 0 });
    });
    expect(await screen.findByText("Nessuna carta trovata")).toBeInTheDocument();
  });

  test("unmatched wizard opens, and closing reloads with loading state only after an update", async () => {
    render(<CarteCarburantePage />);
    await screen.findByText("3 assegnate, 1 non assegnate, 1 bloccate.");
    const wizardButton = screen.getByRole("button", { name: "Wizard driver non matchati" });
    expect(wizardButton).toHaveClass("btn-secondary");
    fireEvent.click(wizardButton);
    expect(screen.getByTestId("unmatched-wizard")).toHaveAttribute("data-open", "true");
    expect(mocks.wizardProps.at(-1)?.operators).toEqual(OPERATORS);

    mocks.calls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "wizard-close-cancel" }));
    expect(screen.getByTestId("unmatched-wizard")).toHaveAttribute("data-open", "false");
    expect(mocks.calls).toEqual([]);

    fireEvent.click(wizardButton);
    const pending = deferred<unknown>();
    mocks.getFuelCards.mockImplementationOnce((params: Record<string, string>) => {
      mocks.calls.push(`cards:${JSON.stringify(params)}`);
      return pending.promise;
    });
    fireEvent.click(screen.getByRole("button", { name: "wizard-close-updated" }));
    expect(screen.getByTestId("unmatched-wizard")).toHaveAttribute("data-open", "false");
    expect(mocks.calls).toEqual(['cards:{"page_size":"50"}', 'operators:{"page_size":"100"}']);
    expect(await screen.findByText("Caricamento carte in corso.")).toBeInTheDocument();
    await act(async () => {
      pending.resolve({ items: [CARDS[0]], total: 1 });
    });
    expect(await screen.findByText("1 assegnate, 0 non assegnate, 1 bloccate.")).toBeInTheDocument();
  });
});
