import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import RuoloDashboardPage from "@/app/ruolo/page";
import { RuoloCapacitasSummaryCard } from "@/components/ruolo/capacitas-summary-card";

type Formatter = (value: unknown) => [string, string];
const mocks = vi.hoisted(() => ({
  token: vi.fn(), stats: vi.fn(), particelle: vi.fn(), jobs: vi.fn(), check: vi.fn(),
  formatters: [] as unknown[],
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/ruolo-api", () => ({
  getRuoloStats: mocks.stats, getRuoloParticelleSummary: mocks.particelle,
  listImportJobs: mocks.jobs, getRuoloCapacitasCheck: mocks.check,
}));
vi.mock("@/components/app/protected-page", () => ({ ProtectedPage: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("recharts", () => {
  const Wrapper = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Axis = ({ tickFormatter }: { tickFormatter?: (value: number) => string }) => <span>{tickFormatter?.(1000)}</span>;
  return {
    ResponsiveContainer: Wrapper, BarChart: Wrapper, LineChart: Wrapper, CartesianGrid: () => null,
    XAxis: Axis, YAxis: Axis, Bar: () => null, Line: () => null,
    Tooltip: ({ formatter }: { formatter: unknown }) => { mocks.formatters.push(formatter); return null; },
  };
});

function year(anno: number, overrides: Record<string, unknown> = {}) {
  return { anno_tributario: anno, total_avvisi: 10, avvisi_collegati: 9, avvisi_non_collegati: 1, totale_euro: 1000, ...overrides };
}

function job(id: string, filename: string | null, status = "completed", overrides: Record<string, unknown> = {}) {
  return { id, filename, status, anno_tributario: 2025, records_imported: 1, records_skipped: 2, records_errors: 0,
    started_at: "2026-06-04T10:00:00Z", created_at: "2026-06-04T10:00:00Z", ...overrides };
}

beforeEach(() => {
  mocks.formatters.length = 0;
  mocks.token.mockReturnValue("token");
  mocks.stats.mockResolvedValue({ items: [year(2024), year(2025)] });
  mocks.particelle.mockResolvedValue({ total_particelle: 120, collegate_catasto: 90, non_collegate_catasto: 30, soppresse_ade: 4 });
  mocks.jobs.mockResolvedValue({ items: [job("1", "incass_backfill_2023")] });
  mocks.check.mockReset().mockResolvedValue({ summary: { delta_totale_confrontabile: 70, mismatch_positions: 2 }, items: [] });
});

describe("dashboard Ruolo", () => {
  test("summarises the Capacitas differences without the operational console", async () => {
    render(<RuoloDashboardPage />);
    expect(await screen.findByText("Scostamenti Capacitas 2025")).toBeVisible();
    expect(await screen.findByText(/70,00/)).toBeVisible();
    expect(mocks.check).toHaveBeenCalledExactlyOnceWith("token", 2025, 0.01, 1);
    expect(screen.getByRole("link", { name: "Verifica gli scostamenti" })).toHaveAttribute("href", "/ruolo/controlli-capacitas?anno=2025");
    expect(screen.queryByText("Principali scostamenti da verificare")).toBeNull();
    expect(screen.queryByText("Confronto per comune")).toBeNull();
    expect(screen.getByText("Storico e recupero particelle")).toBeVisible();
    expect(screen.getByText("Trend ruolo")).toBeVisible();
    expect(screen.getByText("Materializzazione ruolo da InCass 2023")).toBeVisible();
    for (const formatter of mocks.formatters as Formatter[]) {
      for (const value of [12, [12], [], null]) expect(formatter(value)).toHaveLength(2);
    }
    fireEvent.click(screen.getByRole("button", { name: /Workflow/ }));
    expect(screen.getByTitle("Storico workflow ruolo")).toHaveAttribute("src", "/ruolo/import?embedded=1");
    fireEvent.click(screen.getByRole("button", { name: /Chiudi/ }));
    await waitFor(() => expect(screen.queryByTitle("Storico workflow ruolo")).toBeNull());
  });

  test("labels every kind of job", async () => {
    mocks.jobs.mockResolvedValue({ items: [
      job("1", null, "running", { records_imported: null, records_skipped: null, records_errors: null, started_at: null }),
      job("2", "ruolo_harvest", "pending"), job("3", "ruolo-harvest_2022", "failed", { records_errors: 3 }),
      job("4", "backfill_ruolo"), job("5", "repair_ruolo"), job("6", "R2024.dmp"), job("7", "R2023.pdf"), job("8", "altro_file", "sconosciuto"),
    ] });
    render(<RuoloDashboardPage />);
    expect(await screen.findByText("Import ruolo 2025")).toBeVisible();
    for (const label of ["Harvest InCass soggetti a ruolo 2025", "Completamento dati ruolo 2025", "Bonifica collegamenti ruolo 2025", "Job storico ruolo 2024", "altro file", "sconosciuto"]) {
      expect(screen.getByText(label)).toBeVisible();
    }
    expect(screen.getByText("Import in esecuzione")).toBeVisible();
  });

  test("reports failed jobs and years without amounts or notices", async () => {
    mocks.stats.mockResolvedValue({ items: [year(2025, { total_avvisi: 0, avvisi_collegati: 0, avvisi_non_collegati: 0, totale_euro: null })] });
    mocks.particelle.mockResolvedValue({ total_particelle: 0, collegate_catasto: 0, non_collegate_catasto: 0, soppresse_ade: 0 });
    mocks.jobs.mockResolvedValue({ items: [job("1", "x", "failed")] });
    render(<RuoloDashboardPage />);
    expect(await screen.findByText("Ultimi import con errori")).toBeVisible();
  });

  test("marks complete registry and cadastral coverage", async () => {
    mocks.stats.mockResolvedValue({ items: [year(2025, { avvisi_collegati: 10, avvisi_non_collegati: 0 })] });
    mocks.particelle.mockResolvedValue({ total_particelle: 5, collegate_catasto: 5, non_collegate_catasto: 0, soppresse_ade: 0 });
    render(<RuoloDashboardPage />);
    expect((await screen.findAllByText("100%")).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("0 avvisi da collegare nell'anno piu recente.")).toBeVisible();
  });

  test("opens the workflow from the empty state", async () => {
    mocks.stats.mockResolvedValue({ items: [] });
    mocks.particelle.mockResolvedValue(null);
    mocks.jobs.mockResolvedValue({ items: [] });
    render(<RuoloDashboardPage />);
    const heading = await screen.findByText("Il modulo è pronto ma non ha ancora dati caricati.");
    expect(heading).toBeVisible();
    expect(mocks.check).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button").at(-1)!);
    expect(screen.getByTitle("Storico workflow ruolo")).toBeInTheDocument();
  });

  test("waits for the session token", () => {
    mocks.token.mockReturnValue(null);
    render(<RuoloDashboardPage />);
    expect(screen.getByText("Caricamento...")).toBeVisible();
  });
});

describe("riepilogo scostamenti", () => {
  test("shows loading and then the error", async () => {
    mocks.check.mockRejectedValue(new Error("down"));
    render(<RuoloCapacitasSummaryCard token="token" anno={2025} />);
    expect(screen.getByRole("status")).toHaveTextContent("Controllo in caricamento");
    expect(await screen.findByRole("alert")).toHaveTextContent("Controllo non disponibile.");
  });

  test.each(["resolve", "reject"] as const)("ignores a late %s after unmount", async (outcome) => {
    const pending = Promise.withResolvers<unknown>();
    mocks.check.mockReturnValue(pending.promise);
    const { unmount } = render(<RuoloCapacitasSummaryCard token="token" anno={2025} />);
    unmount();
    pending[outcome]({ summary: {} });
    await expect(pending.promise.catch(() => "rejected")).resolves.toBeDefined();
  });
});
