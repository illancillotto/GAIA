import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import StoragePage from "@/app/operazioni/storage/page";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  getStorageLatestMetric: vi.fn(),
  getStorageAlerts: vi.fn(),
  recalculateStorage: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getStorageLatestMetric: mocks.getStorageLatestMetric,
  getStorageAlerts: mocks.getStorageAlerts,
  recalculateStorage: mocks.recalculateStorage,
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

function metric(overrides: Record<string, unknown> = {}) {
  return {
    measured_at: "2026-10-20T08:30:00Z",
    total_bytes_used: 1536,
    quota_bytes: 1024 ** 3,
    percentage_used: 42.25,
    active_alerts: [],
    ...overrides,
  };
}

function metricCardValue(label: string): HTMLElement {
  return screen.getByText(label).nextElementSibling as HTMLElement;
}

function usageBar(): HTMLElement {
  return screen.getByText("Occupazione").nextElementSibling!.firstElementChild as HTMLElement;
}

function thresholdStatus(level: string): string {
  return screen.getByText(level).parentElement!.nextElementSibling!.textContent ?? "";
}

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.getStorageLatestMetric.mockReset().mockImplementation(async () => {
    mocks.calls.push("metric");
    return metric();
  });
  mocks.getStorageAlerts.mockReset().mockImplementation(async () => {
    mocks.calls.push("alerts");
    return [];
  });
  mocks.recalculateStorage.mockReset().mockImplementation(async () => {
    mocks.calls.push("recalculate");
    return {};
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("StoragePage (R455 characterization)", () => {
  test("renders module chrome, loading state and static thresholds before data arrives", async () => {
    const pending = deferred<unknown>();
    mocks.getStorageLatestMetric.mockReturnValueOnce(pending.promise);

    render(<StoragePage />);

    expect(screen.getByRole("heading", { level: 1, name: "Storage allegati" })).toBeInTheDocument();
    expect(screen.getByText("Quota storage allegati e alert sulle soglie.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Monitoraggio");
    expect(screen.getByText("Caricamento storage in corso.")).toBeInTheDocument();
    expect(screen.getByText("Nessun campionamento disponibile, verra generato al primo accesso.")).toBeInTheDocument();
    expect(metricCardValue("Spazio utilizzato")).toHaveTextContent("0 B");
    expect(metricCardValue("Quota totale")).toHaveTextContent("0 B");
    expect(metricCardValue("Percentuale")).toHaveTextContent("0.0%");
    expect(metricCardValue("Percentuale")).toHaveClass("text-green-700");
    expect(metricCardValue("Alert attivi")).toHaveTextContent("0");
    expect(metricCardValue("Alert attivi")).toHaveClass("text-gray-900");
    expect(screen.getByText("Warning")).toBeInTheDocument();
    expect(screen.getByText("Warning alto")).toBeInTheDocument();
    expect(screen.getByText("Critico")).toBeInTheDocument();
    expect(screen.getByText("70%")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(screen.getByText("85%")).toHaveClass("bg-orange-50", "text-orange-700");
    expect(screen.getByText("95%")).toHaveClass("bg-rose-50", "text-rose-700");
    expect(screen.getAllByText("Non superata")).toHaveLength(3);
    expect(screen.getByText("3")).toBeInTheDocument();

    await act(async () => {
      pending.resolve(metric());
    });
    expect(screen.queryByText("Caricamento storage in corso.")).not.toBeInTheDocument();
  });

  test("loads metric and alerts in parallel and renders the success tone below 70%", async () => {
    render(<StoragePage />);

    expect(await screen.findByText("Alert live")).toBeInTheDocument();
    expect(mocks.getStorageLatestMetric).toHaveBeenCalledTimes(1);
    expect(mocks.getStorageLatestMetric).toHaveBeenCalledWith();
    expect(mocks.getStorageAlerts).toHaveBeenCalledTimes(1);
    expect(mocks.getStorageAlerts).toHaveBeenCalledWith();
    expect(mocks.calls).toEqual(["metric", "alerts"]);
    expect(mocks.recalculateStorage).not.toHaveBeenCalled();

    const measured = new Date("2026-10-20T08:30:00Z").toLocaleString("it-IT");
    expect(screen.getByText("Ultimo campionamento")).toBeInTheDocument();
    expect(screen.getByText(`Rilevato il ${measured}.`)).toBeInTheDocument();
    expect(metricCardValue("Spazio utilizzato")).toHaveTextContent("1.5 KB");
    expect(metricCardValue("Quota totale")).toHaveTextContent("1.0 GB");
    expect(metricCardValue("Percentuale")).toHaveTextContent("42.3%");
    expect(metricCardValue("Percentuale")).toHaveClass("text-green-700");
    expect(usageBar()).toHaveClass("h-full", "rounded-full", "bg-emerald-500");
    expect(usageBar()).toHaveStyle({ width: "42.25%" });
    expect(screen.getByText("1.5 KB usati su 1.0 GB.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna soglia attiva al momento.")).toBeInTheDocument();
  });

  test("renders warning tone, active alerts and exceeded thresholds between 70% and 95%", async () => {
    mocks.getStorageLatestMetric.mockResolvedValueOnce(metric({ total_bytes_used: 512, quota_bytes: 5 * 1024 ** 4, percentage_used: 70 }));
    mocks.getStorageAlerts.mockResolvedValueOnce([
      { id: "a1", level: "warning", threshold: 70, triggered_at: "2026-10-20T08:00:00Z" },
      { id: "a2", level: "high", threshold: 85, triggered_at: "2026-10-20T08:10:00Z" },
    ]);

    render(<StoragePage />);

    expect(await screen.findByText("2 soglie attive richiedono presidio.")).toBeInTheDocument();
    expect(metricCardValue("Spazio utilizzato")).toHaveTextContent("512 B");
    expect(metricCardValue("Quota totale")).toHaveTextContent("5.0 TB");
    expect(metricCardValue("Percentuale")).toHaveTextContent("70.0%");
    expect(metricCardValue("Percentuale")).toHaveClass("text-amber-600");
    expect(metricCardValue("Alert attivi")).toHaveTextContent("2");
    expect(metricCardValue("Alert attivi")).toHaveClass("text-amber-600");
    expect(usageBar()).toHaveClass("bg-amber-500");
    expect(screen.getByText("512 B usati su 5.0 TB.")).toBeInTheDocument();
    expect(thresholdStatus("70%")).toBe("Superata");
    expect(thresholdStatus("85%")).toBe("Superata");
    expect(thresholdStatus("95%")).toBe("Non superata");
    expect(screen.getAllByText("2")).toHaveLength(2);
  });

  test("renders danger tone at 95% and caps the usage bar width at 100%", async () => {
    mocks.getStorageLatestMetric.mockResolvedValueOnce(metric({ total_bytes_used: 1024 ** 5, percentage_used: 120 }));
    mocks.getStorageAlerts.mockResolvedValueOnce([{ id: "a3", level: "critical", threshold: 95, triggered_at: "2026-10-20T08:20:00Z" }]);

    render(<StoragePage />);

    expect(await screen.findByText("1 soglie attive richiedono presidio.")).toBeInTheDocument();
    expect(metricCardValue("Spazio utilizzato")).toHaveTextContent("1024.0 TB");
    expect(metricCardValue("Percentuale")).toHaveTextContent("120.0%");
    expect(metricCardValue("Percentuale")).toHaveClass("text-red-600");
    expect(usageBar()).toHaveClass("bg-rose-500");
    expect(usageBar()).toHaveStyle({ width: "100%" });
    expect(thresholdStatus("95%")).toBe("Superata");
    expect(thresholdStatus("70%")).toBe("Non superata");
  });

  test("treats a missing metric and a non-array alerts payload as empty", async () => {
    mocks.getStorageLatestMetric.mockResolvedValueOnce(null);
    mocks.getStorageAlerts.mockResolvedValueOnce({ items: [] });

    render(<StoragePage />);

    expect(await screen.findByText("0 B usati su 0 B.")).toBeInTheDocument();
    expect(screen.getByText("Nessun campionamento disponibile, verra generato al primo accesso.")).toBeInTheDocument();
    expect(metricCardValue("Percentuale")).toHaveTextContent("0.0%");
    expect(usageBar()).toHaveStyle({ width: "0%" });
    expect(screen.getByText("Nessuna soglia attiva al momento.")).toBeInTheDocument();
  });

  test("shows the Error message when loading fails", async () => {
    mocks.getStorageAlerts.mockRejectedValueOnce(new Error("Storage non raggiungibile"));

    render(<StoragePage />);

    expect(await screen.findByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Storage non raggiungibile")).toBeInTheDocument();
    expect(screen.getByText("Storage non raggiungibile").parentElement).toHaveClass("bg-red-50");
    expect(screen.queryByText("Ultimo campionamento")).not.toBeInTheDocument();
    expect(screen.getByText("0 B usati su 0 B.")).toBeInTheDocument();
  });

  test("falls back to the load message for non-Error rejections", async () => {
    mocks.getStorageLatestMetric.mockRejectedValueOnce("boom");

    render(<StoragePage />);

    expect(await screen.findByText("Errore nel caricamento storage")).toBeInTheDocument();
    expect(screen.getByText("Caricamento non riuscito")).toBeInTheDocument();
  });

  test("recalculates then reloads, disabling the button while refreshing and clearing a previous error", async () => {
    mocks.getStorageLatestMetric.mockRejectedValueOnce(new Error("Prima lettura fallita"));
    const recalc = deferred<unknown>();
    mocks.recalculateStorage.mockImplementationOnce(() => {
      mocks.calls.push("recalculate");
      return recalc.promise;
    });

    render(<StoragePage />);
    expect(await screen.findByText("Prima lettura fallita")).toBeInTheDocument();
    mocks.calls.length = 0;

    const button = screen.getByRole("button", { name: "Ricalcola quota" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("btn-secondary", "mt-3");
    expect(button).toBeEnabled();
    fireEvent.click(button);

    const busy = await screen.findByRole("button", { name: "Ricalcolo in corso..." });
    expect(busy).toBeDisabled();
    expect(mocks.recalculateStorage).toHaveBeenCalledWith();
    expect(mocks.calls).toEqual(["recalculate"]);

    await act(async () => {
      recalc.resolve({});
    });

    expect(await screen.findByRole("button", { name: "Ricalcola quota" })).toBeEnabled();
    expect(mocks.calls).toEqual(["recalculate", "metric", "alerts"]);
    expect(screen.queryByText("Prima lettura fallita")).not.toBeInTheDocument();
    expect(screen.getByText("Ultimo campionamento")).toBeInTheDocument();
  });

  test("shows the Error message when recalculation fails and does not reload", async () => {
    mocks.recalculateStorage.mockRejectedValueOnce(new Error("Ricalcolo rifiutato"));

    render(<StoragePage />);
    expect(await screen.findByText("Alert live")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ricalcola quota" }));

    expect(await screen.findByText("Ricalcolo rifiutato")).toBeInTheDocument();
    expect(screen.getByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ricalcola quota" })).toBeEnabled();
    expect(mocks.getStorageLatestMetric).toHaveBeenCalledTimes(1);
    expect(mocks.getStorageAlerts).toHaveBeenCalledTimes(1);
  });

  test("falls back to the recalculation message for non-Error rejections", async () => {
    mocks.recalculateStorage.mockRejectedValueOnce({ detail: "no" });

    render(<StoragePage />);
    expect(await screen.findByText("Alert live")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ricalcola quota" }));

    await waitFor(() => expect(screen.getByText("Errore nel ricalcolo storage")).toBeInTheDocument());
  });
});
