import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import PratichePage from "@/app/operazioni/pratiche/page";

const mocks = vi.hoisted(() => ({
  getCases: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getCases: mocks.getCases,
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
    children: (context: { currentUser: unknown }) => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children({ currentUser: { id: 1 } })}
    </section>
  ),
}));

function metricValue(label: string): string | null {
  const labelNode = screen.getByText(label, { selector: "p.mb-1\\.5" });
  return labelNode.nextElementSibling?.textContent ?? null;
}

function activeFilterLabel(): string | null {
  return screen.getByText("Filtro attivo").nextElementSibling?.textContent ?? null;
}

describe("PratichePage (R514 characterization)", () => {
  beforeEach(() => {
    mocks.getCases.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("renders module shell, loading state, then the case list with counts and fallbacks", async () => {
    let resolveCases!: (value: unknown) => void;
    mocks.getCases.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCases = resolve;
      }),
    );

    render(<PratichePage />);

    expect(screen.getByRole("heading", { level: 1, name: "Pratiche" })).toBeInTheDocument();
    expect(screen.getByText("Pratiche interne: assegnazione, stati e chiusura.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Lista");
    expect(screen.getByText("Caricamento pratiche in corso.")).toBeInTheDocument();
    expect(activeFilterLabel()).toBe("Tutti gli stati");
    expect(mocks.getCases).toHaveBeenCalledTimes(1);
    expect(mocks.getCases).toHaveBeenNthCalledWith(1, { page_size: "50" });

    resolveCases({
      total: 12,
      items: [
        { id: "c1", title: "Perdita canale", case_number: "PR-001", created_at: "2026-03-05T10:00:00Z", status: "open" },
        { id: "c2", status: "assigned" },
        { id: "c3", title: "Lavori", case_number: "PR-003", status: "in_progress" },
        { id: "c4", title: "Chiusa", case_number: "PR-004", status: "closed" },
        { id: "c5", title: "Risolta", case_number: "PR-005", status: "resolved" },
        { id: "c6", title: "Strana", case_number: "PR-006", status: "weird_state" },
      ],
    });

    expect(await screen.findByText("Perdita canale")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento pratiche in corso.")).not.toBeInTheDocument();

    const expectedDate = new Date("2026-03-05T10:00:00Z").toLocaleDateString("it-IT");
    expect(screen.getByText(`PR-001 · ${expectedDate}`)).toBeInTheDocument();
    expect(screen.getByText("Senza titolo")).toBeInTheDocument();
    expect(screen.getByText("Pratica senza numero")).toBeInTheDocument();
    expect(screen.getByText("PR-003")).toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/operazioni/pratiche/c1",
      "/operazioni/pratiche/c2",
      "/operazioni/pratiche/c3",
      "/operazioni/pratiche/c4",
      "/operazioni/pratiche/c5",
      "/operazioni/pratiche/c6",
    ]);

    const knownStatus = screen.getAllByText("Aperta").find((node) => node.tagName === "SPAN");
    expect(knownStatus).toHaveClass("bg-sky-50", "text-sky-700");
    const unknownStatus = screen.getByText("weird_state");
    expect(unknownStatus).toHaveClass("bg-gray-100", "text-gray-600");

    expect(screen.getByText("Stati sotto controllo")).toBeInTheDocument();
    expect(
      screen.getByText("2 pratiche aperte o assegnate, 1 in lavorazione, 2 completate."),
    ).toBeInTheDocument();
    expect(metricValue("Pratiche totali")).toBe("12");
    expect(metricValue("Aperte / Assegnate")).toBe("2");
    expect(metricValue("In lavorazione")).toBe("1");
    expect(metricValue("Chiuse / Risolte")).toBe("2");
    expect(screen.getByText("Coda pratiche").parentElement?.nextElementSibling?.textContent).toBe("6");
  });

  test("falls back to empty items and zero total, shows empty state", async () => {
    mocks.getCases.mockResolvedValueOnce({});

    render(<PratichePage />);

    expect(await screen.findByText("Nessuna pratica trovata")).toBeInTheDocument();
    expect(screen.getByText("Non risultano pratiche con i filtri correnti.")).toBeInTheDocument();
    expect(metricValue("Pratiche totali")).toBe("0");
    expect(
      screen.getByText("0 pratiche aperte o assegnate, 0 in lavorazione, 0 completate."),
    ).toBeInTheDocument();
  });

  test("shows the Error message and the fallback for non-Error failures, then clears on success", async () => {
    mocks.getCases.mockRejectedValueOnce(new Error("Servizio non disponibile"));

    render(<PratichePage />);

    expect(await screen.findByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Servizio non disponibile")).toBeInTheDocument();
    expect(screen.queryByText("Stati sotto controllo")).not.toBeInTheDocument();
    expect(screen.getByText("Nessuna pratica trovata")).toBeInTheDocument();

    mocks.getCases.mockRejectedValueOnce("boom");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "closed" } });

    expect(await screen.findByText("Errore nel caricamento pratiche")).toBeInTheDocument();
    expect(mocks.getCases).toHaveBeenNthCalledWith(2, { page_size: "50", status: "closed" });

    mocks.getCases.mockResolvedValueOnce({ items: [], total: 0 });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "resolved" } });

    expect(await screen.findByText("Stati sotto controllo")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento non riuscito")).not.toBeInTheDocument();
    expect(mocks.getCases).toHaveBeenNthCalledWith(3, { page_size: "50", status: "resolved" });
  });

  test("filter options drive the status param and the active filter label", async () => {
    mocks.getCases.mockResolvedValue({ items: [], total: 0 });

    render(<PratichePage />);
    await waitFor(() => expect(screen.getByText("Nessuna pratica trovata")).toBeInTheDocument());

    const select = screen.getByRole("combobox");
    expect(Array.from((select as HTMLSelectElement).options).map((option) => [option.value, option.text])).toEqual([
      ["", "Tutti gli stati"],
      ["open", "Aperta"],
      ["assigned", "Assegnata"],
      ["in_progress", "In lavorazione"],
      ["resolved", "Risolto"],
      ["closed", "Chiusa"],
    ]);

    const expectedLabels: Record<string, string> = {
      open: "Aperta",
      assigned: "Assegnata",
      in_progress: "In lavorazione",
      resolved: "Risolto",
      closed: "Chiusa",
    };
    let call = 1;
    for (const [value, label] of Object.entries(expectedLabels)) {
      fireEvent.change(select, { target: { value } });
      call += 1;
      await waitFor(() => expect(mocks.getCases).toHaveBeenCalledTimes(call));
      expect(mocks.getCases).toHaveBeenNthCalledWith(call, { page_size: "50", status: value });
      expect(activeFilterLabel()).toBe(label);
    }

    // A value outside the rendered options cannot be selected: the select falls back to "".
    fireEvent.change(select, { target: { value: "cancelled" } });
    call += 1;
    await waitFor(() => expect(mocks.getCases).toHaveBeenCalledTimes(call));
    expect(mocks.getCases).toHaveBeenNthCalledWith(call, { page_size: "50" });
    expect(activeFilterLabel()).toBe("Tutti gli stati");
  });
});
