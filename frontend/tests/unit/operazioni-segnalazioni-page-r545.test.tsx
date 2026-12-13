import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import SegnalazioniPage from "@/app/operazioni/segnalazioni/page";

const mocks = vi.hoisted(() => ({
  getReports: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getReports: mocks.getReports,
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

function metricValue(label: string): string | null | undefined {
  return screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("SegnalazioniPage", () => {
  test("renders the module shell, loading state and requests the first 50 reports once", async () => {
    let resolve!: (value: unknown) => void;
    mocks.getReports.mockReturnValue(
      new Promise((res) => {
        resolve = res;
      }),
    );

    render(<SegnalazioniPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Segnalazioni" })).toBeInTheDocument();
    expect(screen.getByText("Segnalazioni dal campo e collegamento alle pratiche interne.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Lista");
    expect(screen.getByText("Caricamento segnalazioni in corso.")).toBeInTheDocument();
    expect(screen.getByText("0 segnalazioni già collegate a pratica, 0 ancora da agganciare.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri cruscotto" })).toHaveAttribute("href", "/operazioni/segnalazioni/cruscotto");
    expect(mocks.getReports).toHaveBeenCalledTimes(1);
    expect(mocks.getReports).toHaveBeenCalledWith({ page_size: "50" });

    resolve({ items: [], total: 0 });
    expect(await screen.findByText("Nessuna segnalazione")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento segnalazioni in corso.")).not.toBeInTheDocument();
  });

  test("renders linked and unlinked reports with metrics, meta fallbacks and statuses", async () => {
    mocks.getReports.mockResolvedValue({
      total: 7,
      items: [
        {
          id: "r1",
          title: "Perdita condotta",
          report_number: "SEG-001",
          created_at: "2026-03-04T10:00:00Z",
          internal_case_id: "case-1",
          status: "in_progress",
        },
        { id: "r2" },
        { id: "r3", title: "Argine", report_number: "SEG-003", internal_case_id: null, status: "closed" },
      ],
    });

    render(<SegnalazioniPage />);

    expect(await screen.findByText("Perdita condotta")).toBeInTheDocument();
    expect(screen.getByText("1 segnalazioni già collegate a pratica, 2 ancora da agganciare.")).toBeInTheDocument();
    expect(metricValue("Segnalazioni totali")).toBe("7");
    expect(metricValue("Con pratica")).toBe("1");
    expect(metricValue("Senza pratica")).toBe("2");

    const date = new Date("2026-03-04T10:00:00Z").toLocaleDateString("it-IT");
    expect(screen.getByText(`SEG-001 · ${date}`)).toBeInTheDocument();
    expect(screen.getByText("Senza titolo")).toBeInTheDocument();
    expect(screen.getByText("Segnalazione senza numero")).toBeInTheDocument();
    expect(screen.getByText("SEG-003")).toBeInTheDocument();
    expect(screen.getByText("in_progress")).toBeInTheDocument();
    expect(screen.getByText("submitted")).toBeInTheDocument();
    expect(screen.getByText("closed")).toBeInTheDocument();
    expect(screen.getAllByText("Con pratica")).toHaveLength(2);
    expect(screen.getAllByText("Senza pratica")).toHaveLength(3);

    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toEqual([
      "/operazioni/segnalazioni/cruscotto",
      "/operazioni/segnalazioni/r1",
      "/operazioni/segnalazioni/r2",
      "/operazioni/segnalazioni/r3",
    ]);
    expect(screen.getByText("Con pratica", { selector: "span.bg-emerald-50" })).toBeInTheDocument();
    expect(screen.getAllByText("Senza pratica", { selector: "span.bg-amber-50" })).toHaveLength(2);
  });

  test("falls back to empty items and zero total when the payload omits them", async () => {
    mocks.getReports.mockResolvedValue({});

    render(<SegnalazioniPage />);

    expect(await screen.findByText("Non risultano segnalazioni registrate.")).toBeInTheDocument();
    expect(metricValue("Segnalazioni totali")).toBe("0");
  });

  test("shows the Error message in the danger notice when loading fails", async () => {
    mocks.getReports.mockRejectedValue(new Error("Servizio non disponibile"));

    render(<SegnalazioniPage />);

    expect(await screen.findByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Servizio non disponibile")).toBeInTheDocument();
    expect(screen.queryByText("Situazione attuale")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Nessuna segnalazione")).toBeInTheDocument());
  });

  test("uses the fallback message when the rejection is not an Error", async () => {
    mocks.getReports.mockRejectedValue("boom");

    render(<SegnalazioniPage />);

    expect(await screen.findByText("Errore nel caricamento segnalazioni")).toBeInTheDocument();
  });
});
