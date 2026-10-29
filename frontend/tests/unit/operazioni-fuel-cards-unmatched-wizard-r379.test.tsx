import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { FuelCardsUnmatchedWizard } from "@/components/operazioni/fuel-cards-unmatched-wizard";

const mocks = vi.hoisted(() => ({
  assignFuelCard: vi.fn(),
  getUnmatchedFuelCards: vi.fn(),
  ignoreFuelCardDriver: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  assignFuelCard: mocks.assignFuelCard,
  getUnmatchedFuelCards: mocks.getUnmatchedFuelCards,
  ignoreFuelCardDriver: mocks.ignoreFuelCardDriver,
}));

type Card = {
  id: string;
  pan: string;
  codice: string | null;
  sigla: string | null;
  cod: string | null;
  driver: string | null;
  is_blocked: boolean;
  expires_at: string | null;
};

function makeCard(overrides: Partial<Card> & { id: string }): Card {
  return {
    pan: `PAN-${overrides.id}`,
    codice: null,
    sigla: null,
    cod: null,
    driver: null,
    is_blocked: false,
    expires_at: null,
    ...overrides,
  };
}

const operators = [
  { id: "op-rossi", first_name: "Mario", last_name: "Rossi", email: null, username: null },
  { id: "op-bianchi", first_name: "Luca", last_name: "Bianchi", email: "luca@example.test", username: null },
  { id: "op-email", first_name: null, last_name: null, email: "verdi@example.test", username: null },
  { id: "op-user", first_name: null, last_name: null, email: null, username: "neri" },
  { id: "op-anon", first_name: null, last_name: null, email: null, username: null },
  { id: "op-punct", first_name: null, last_name: null, email: "()", username: null },
];

const cards = [
  makeCard({ id: "c-exact", driver: "ROSSI, MARIO (123)", codice: "K1", sigla: "AB" }),
  makeCard({ id: "c-none", driver: null }),
  makeCard({ id: "c-weak", driver: "Sconosciuto Tizio" }),
];

async function waitLoaded(expectedCalls: number) {
  await waitFor(() => expect(mocks.getUnmatchedFuelCards).toHaveBeenCalledTimes(expectedCalls));
  await waitFor(() => expect(screen.queryByText("Caricamento in corso.")).not.toBeInTheDocument());
}

function renderWizard(onClose = vi.fn()) {
  const view = render(<FuelCardsUnmatchedWizard open operators={operators} onClose={onClose} />);
  return { ...view, onClose };
}

function operatorSelect(): HTMLSelectElement {
  return screen.getByRole("combobox") as HTMLSelectElement;
}

beforeEach(() => {
  mocks.getUnmatchedFuelCards.mockResolvedValue({ items: cards, total: 7 });
  mocks.assignFuelCard.mockResolvedValue({});
  mocks.ignoreFuelCardDriver.mockResolvedValue({});
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("FuelCardsUnmatchedWizard", () => {
  test("renders nothing and does not load while closed", () => {
    const { container } = render(<FuelCardsUnmatchedWizard open={false} operators={operators} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    expect(mocks.getUnmatchedFuelCards).not.toHaveBeenCalled();
  });

  test("loads the unmatched cards and lists them with driver details", async () => {
    renderWizard();
    expect(screen.getByText("Caricamento in corso.")).toBeInTheDocument();
    await waitLoaded(1);
    expect(mocks.getUnmatchedFuelCards).toHaveBeenCalledWith({ page_size: "50" });
    expect(screen.getByText("Wizard match driver")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("PAN PAN-c-exact")).toBeInTheDocument();
    expect(screen.getByText("Driver: ROSSI, MARIO (123) · Codice K1 · AB")).toBeInTheDocument();
    expect(screen.getByText("Driver: —")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una carta a sinistra per assegnarla manualmente.")).toBeInTheDocument();
  });

  test("falls back to the item count, then zero, when total is missing", async () => {
    mocks.getUnmatchedFuelCards.mockResolvedValueOnce({ items: [cards[0]] });
    renderWizard();
    await waitLoaded(1);
    expect(screen.getByText("1")).toBeInTheDocument();

    mocks.getUnmatchedFuelCards.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    await waitLoaded(2);
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("Nessuna carta da matchare.")).toBeInTheDocument();
  });

  test("shows load errors with the Error message or the fallback text", async () => {
    mocks.getUnmatchedFuelCards.mockRejectedValueOnce(new Error("boom"));
    renderWizard();
    await waitLoaded(1);
    expect(screen.getByText("boom")).toBeInTheDocument();

    mocks.getUnmatchedFuelCards.mockRejectedValueOnce("nope");
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    await waitLoaded(2);
    expect(screen.getByText("Errore caricamento carte non matchate")).toBeInTheDocument();
  });

  test("preselects the suggested operator and filters the operator options", async () => {
    renderWizard();
    await waitLoaded(1);

    fireEvent.click(screen.getByText("PAN PAN-c-exact").closest("button") as HTMLButtonElement);
    expect(screen.getByText("Carta selezionata")).toBeInTheDocument();
    expect(operatorSelect().value).toBe("op-rossi");
    expect(screen.getByText("Suggerimento:")).toBeInTheDocument();
    expect(screen.getAllByText("Rossi Mario").length).toBeGreaterThan(0);
    const optionLabels = Array.from(operatorSelect().options).map((opt) => opt.textContent);
    expect(optionLabels).toEqual([
      "Seleziona operatore…",
      "()",
      "Bianchi Luca",
      "neri",
      "Operatore",
      "Rossi Mario",
      "verdi@example.test",
    ]);

    fireEvent.change(screen.getByPlaceholderText("Cerca operatore..."), { target: { value: "  BIAN " } });
    expect(Array.from(operatorSelect().options).map((opt) => opt.textContent)).toEqual([
      "Seleziona operatore…",
      "Bianchi Luca",
    ]);

    fireEvent.click(screen.getByText("PAN PAN-c-none").closest("button") as HTMLButtonElement);
    expect(operatorSelect().value).toBe("");
    expect(screen.getByPlaceholderText("Cerca operatore...")).toHaveValue("");
    expect(screen.getAllByText("Driver: —")).toHaveLength(2);
    expect(screen.queryByText("Suggerimento:")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("PAN PAN-c-weak").closest("button") as HTMLButtonElement);
    expect(operatorSelect().value).toBe("");
    expect(screen.queryByText("Suggerimento:")).not.toBeInTheDocument();
  });

  test("highlights only the selected card in the list", async () => {
    renderWizard();
    await waitLoaded(1);
    const exactButton = screen.getByText("PAN PAN-c-exact").closest("button") as HTMLButtonElement;
    const weakButton = screen.getByText("PAN PAN-c-weak").closest("button") as HTMLButtonElement;
    expect(exactButton).toHaveAttribute("type", "button");
    expect(exactButton).not.toHaveClass("bg-[#edf5f0]");
    expect(weakButton).toHaveClass("hover:shadow-sm");

    fireEvent.click(exactButton);
    expect(exactButton).toHaveClass("border-[#1D4E35]/30", "bg-[#edf5f0]");
    expect(exactButton).not.toHaveClass("hover:shadow-sm");
    expect(weakButton).not.toHaveClass("bg-[#edf5f0]");
    expect(screen.getByText("Driver: Sconosciuto Tizio")).toBeInTheDocument();
  });

  test("suggests operators by containment and token overlap", async () => {
    mocks.getUnmatchedFuelCards.mockResolvedValueOnce({
      items: [
        makeCard({ id: "c-contains", driver: "BIANCHI LUCA EXTRA" }),
        makeCard({ id: "c-overlap", driver: "Test Verdi Example zz" }),
        makeCard({ id: "c-blank", driver: "(solo)" }),
      ],
      total: 3,
    });
    renderWizard();
    await waitLoaded(1);

    fireEvent.click(screen.getByText("PAN PAN-c-contains").closest("button") as HTMLButtonElement);
    expect(operatorSelect().value).toBe("op-bianchi");

    fireEvent.click(screen.getByText("PAN PAN-c-overlap").closest("button") as HTMLButtonElement);
    expect(operatorSelect().value).toBe("op-email");

    fireEvent.click(screen.getByText("PAN PAN-c-blank").closest("button") as HTMLButtonElement);
    expect(operatorSelect().value).toBe("");
  });

  test("requires an operator before assigning", async () => {
    renderWizard();
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-none").closest("button") as HTMLButtonElement);
    fireEvent.click(screen.getByRole("button", { name: "Assegna carta" }));
    expect(screen.getByText("Seleziona un operatore per completare l'assegnazione.")).toBeInTheDocument();
    expect(mocks.assignFuelCard).not.toHaveBeenCalled();
  });

  test("assigns the card with the trimmed note, reloads and reports the update on close", async () => {
    const { onClose } = renderWizard();
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-exact").closest("button") as HTMLButtonElement);
    fireEvent.change(screen.getByPlaceholderText("Es. correzione manuale driver"), { target: { value: "  nota  " } });
    fireEvent.click(screen.getByRole("button", { name: "Assegna carta" }));
    expect(screen.getByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    await waitLoaded(2);
    await waitFor(() => expect(screen.getByRole("button", { name: "Chiudi" })).toBeEnabled());
    expect(mocks.assignFuelCard).toHaveBeenCalledWith("c-exact", {
      wc_operator_id: "op-rossi",
      driver_raw: "ROSSI, MARIO (123)",
      note: "nota",
    });
    expect(screen.getByText("Seleziona una carta a sinistra per assegnarla manualmente.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  test("assigns a card without driver and blank note as null fields", async () => {
    renderWizard();
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-none").closest("button") as HTMLButtonElement);
    fireEvent.change(operatorSelect(), { target: { value: "op-user" } });
    fireEvent.change(screen.getByPlaceholderText("Es. correzione manuale driver"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Assegna carta" }));
    await waitLoaded(2);
    expect(mocks.assignFuelCard).toHaveBeenCalledWith("c-none", { wc_operator_id: "op-user", driver_raw: null, note: null });
  });

  test("shows assignment errors with the Error message or the fallback text", async () => {
    renderWizard();
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-exact").closest("button") as HTMLButtonElement);

    mocks.assignFuelCard.mockRejectedValueOnce(new Error("assign boom"));
    fireEvent.click(screen.getByRole("button", { name: "Assegna carta" }));
    expect(await screen.findByText("assign boom")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Assegna carta" })).toBeEnabled());

    mocks.assignFuelCard.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Assegna carta" }));
    expect(await screen.findByText("Assegnazione non riuscita")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Assegna carta" })).toBeEnabled());
    expect(mocks.getUnmatchedFuelCards).toHaveBeenCalledTimes(1);
  });

  test("ignores the driver with the trimmed note or null and reloads", async () => {
    renderWizard();
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-weak").closest("button") as HTMLButtonElement);
    fireEvent.change(screen.getByPlaceholderText("Es. correzione manuale driver"), { target: { value: " skip " } });
    fireEvent.click(screen.getByRole("button", { name: "Segna driver come ignorato" }));
    await waitLoaded(2);
    expect(mocks.ignoreFuelCardDriver).toHaveBeenLastCalledWith("c-weak", "skip");

    fireEvent.click(screen.getByText("PAN PAN-c-weak").closest("button") as HTMLButtonElement);
    fireEvent.click(screen.getByRole("button", { name: "Segna driver come ignorato" }));
    await waitLoaded(3);
    expect(mocks.ignoreFuelCardDriver).toHaveBeenLastCalledWith("c-weak", null);
  });

  test("shows ignore errors with the Error message or the fallback text", async () => {
    renderWizard();
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-weak").closest("button") as HTMLButtonElement);

    mocks.ignoreFuelCardDriver.mockRejectedValueOnce(new Error("ignore boom"));
    fireEvent.click(screen.getByRole("button", { name: "Segna driver come ignorato" }));
    expect(await screen.findByText("ignore boom")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Segna driver come ignorato" })).toBeEnabled());

    mocks.ignoreFuelCardDriver.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByRole("button", { name: "Segna driver come ignorato" }));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Segna driver come ignorato" })).toBeEnabled());
    expect(mocks.getUnmatchedFuelCards).toHaveBeenCalledTimes(1);
  });

  test("closes without updates and resets its state when reopened", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<FuelCardsUnmatchedWizard open operators={operators} onClose={onClose} />);
    await waitLoaded(1);
    fireEvent.click(screen.getByText("PAN PAN-c-exact").closest("button") as HTMLButtonElement);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(false);

    rerender(<FuelCardsUnmatchedWizard open={false} operators={operators} onClose={onClose} />);
    expect(screen.queryByText("Wizard match driver")).not.toBeInTheDocument();

    rerender(<FuelCardsUnmatchedWizard open operators={operators} onClose={onClose} />);
    await waitLoaded(2);
    expect(screen.getByText("Seleziona una carta a sinistra per assegnarla manualmente.")).toBeInTheDocument();
  });
});
