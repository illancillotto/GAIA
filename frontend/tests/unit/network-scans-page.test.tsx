import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import NetworkScansPage from "@/app/network/scans/page";
import type { NetworkScan } from "@/types/api";

// Caratterizzazione della pagina storico scansioni del modulo rete (R787):
// caricamento, errori, avvio scansione/discovery, card snapshot e stato vuoto.

const mocks = vi.hoisted(() => ({
  getScans: vi.fn(),
  triggerScan: vi.fn(),
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
    description,
    breadcrumb,
  }: {
    children: (context: { token: string }) => ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
  }) => (
    <main>
      <h1>{title}</h1>
      <p>{description}</p>
      <p>{breadcrumb}</p>
      {children({ token: "token" })}
    </main>
  ),
}));

vi.mock("@/lib/api", () => ({
  getNetworkScans: (...args: unknown[]) => mocks.getScans(...args),
  triggerNetworkScan: (...args: unknown[]) => mocks.triggerScan(...args),
}));

function makeScan(overrides: Partial<NetworkScan> = {}): NetworkScan {
  return {
    id: 5,
    network_range: "10.0.0.0/24",
    scan_type: "incremental",
    status: "completed",
    hosts_scanned: 254,
    active_hosts: 12,
    discovered_devices: 11,
    initiated_by: null,
    notes: null,
    started_at: "2026-10-01T10:00:00Z",
    completed_at: "2026-10-01T10:05:00Z",
    delta: { new_devices_count: 7, missing_devices_count: 0, changed_devices_count: 9 },
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function metricCard(card: HTMLElement, label: string) {
  return within(card).getByText(label).parentElement as HTMLElement;
}

describe("NetworkScansPage", () => {
  beforeEach(() => {
    mocks.getScans.mockReset();
    mocks.triggerScan.mockReset();
  });

  test("renders page chrome and the empty state when no scans exist", async () => {
    mocks.getScans.mockResolvedValue([]);

    render(<NetworkScansPage />);

    expect(screen.getByRole("heading", { name: "Scansioni" })).toBeInTheDocument();
    expect(screen.getByText("Storico degli snapshot di rete eseguiti manualmente o da scheduler.")).toBeInTheDocument();
    expect(screen.getByText("Storico")).toBeInTheDocument();
    expect(screen.getByText("Rilevamento rete")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Storico snapshot e discovery operativa" })).toBeInTheDocument();
    expect(await screen.findByText("Nessuna scansione disponibile.")).toBeInTheDocument();
    expect(mocks.getScans).toHaveBeenCalledWith("token");
    expect(screen.queryByText("Storico non disponibile")).not.toBeInTheDocument();
  });

  test("renders a card per scan with type badge, label, initiator and metric tones", async () => {
    mocks.getScans.mockResolvedValue([
      makeScan({ id: 5, scan_type: "incremental", initiated_by: "admin" }),
      makeScan({
        id: 6,
        scan_type: "arp",
        status: "running",
        network_range: "192.168.1.0/24",
        delta: { new_devices_count: 0, missing_devices_count: 3, changed_devices_count: 0 },
      }),
    ]);

    render(<NetworkScansPage />);

    const fullTitle = await screen.findByText("Snapshot #5");
    const fullCard = fullTitle.closest("article") as HTMLElement;
    expect(within(fullCard).getByText("Completa")).toBeInTheDocument();
    expect(within(fullCard).getByText("completed")).toBeInTheDocument();
    expect(within(fullCard).getByText("Scansione completa · Range 10.0.0.0/24")).toBeInTheDocument();
    expect(within(fullCard).getByText("admin")).toBeInTheDocument();
    expect(within(fullCard).getByText(new Date("2026-10-01T10:00:00Z").toLocaleString("it-IT"))).toBeInTheDocument();
    expect(within(fullCard).getByRole("link", { name: "Apri dettaglio" })).toHaveAttribute("href", "/network/scans/5");
    expect(within(fullCard).getByText("Snapshot coerente dello stato rete")).toBeInTheDocument();
    expect(within(fullCard).getByText("Delta calcolato rispetto alla scansione precedente")).toBeInTheDocument();

    const expectedFull: Array<[string, string, string]> = [
      ["Host scanditi", "254", "border-gray-100 bg-gray-50/80"],
      ["Host attivi", "12", "border-emerald-100 bg-emerald-50/70"],
      ["Aggiornati", "11", "border-gray-100 bg-gray-50/80"],
      ["Nuovi", "7", "border-amber-100 bg-amber-50/70"],
      ["Scomparsi", "0", "border-gray-100 bg-gray-50/80"],
      ["Modificati", "9", "border-amber-100 bg-amber-50/70"],
    ];
    for (const [label, value, toneClass] of expectedFull) {
      const card = metricCard(fullCard, label);
      expect(card).toHaveClass(...toneClass.split(" "));
      expect(within(card).getByText(value)).toBeInTheDocument();
    }

    const arpCard = screen.getByText("Snapshot #6").closest("article") as HTMLElement;
    expect(within(arpCard).getByText("ARP")).toBeInTheDocument();
    expect(within(arpCard).getByText("running")).toBeInTheDocument();
    expect(within(arpCard).getByText("Discovery ARP · Range 192.168.1.0/24")).toBeInTheDocument();
    expect(within(arpCard).getByText("scheduler")).toBeInTheDocument();
    expect(metricCard(arpCard, "Nuovi")).toHaveClass("border-gray-100", "bg-gray-50/80");
    expect(metricCard(arpCard, "Scomparsi")).toHaveClass("border-amber-100", "bg-amber-50/70");
    expect(metricCard(arpCard, "Modificati")).toHaveClass("border-gray-100", "bg-gray-50/80");
    expect(within(arpCard).getByRole("link", { name: "Apri dettaglio" })).toHaveAttribute("href", "/network/scans/6");

    expect(screen.queryByText("Nessuna scansione disponibile.")).not.toBeInTheDocument();
  });

  test.each([
    { name: "Error instance", rejection: new Error("Backend giu"), message: "Backend giu" },
    { name: "non-Error value", rejection: "boom", message: "Errore nel caricamento scansioni" },
  ])("shows the load error panel and hides the empty state ($name)", async ({ rejection, message }) => {
    mocks.getScans.mockRejectedValue(rejection);

    render(<NetworkScansPage />);

    expect(await screen.findByText("Storico non disponibile")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Nessuna scansione disponibile.")).not.toBeInTheDocument();
  });

  test.each([
    { button: "Discovery ARP", scanType: "arp" },
    { button: "Scansione completa", scanType: "incremental" },
  ])("triggers a $scanType scan, disables both buttons while running and reloads", async ({ button, scanType }) => {
    mocks.getScans.mockResolvedValueOnce([]).mockResolvedValueOnce([makeScan({ id: 9 })]);
    const pending = deferred<void>();
    mocks.triggerScan.mockReturnValue(pending.promise);

    render(<NetworkScansPage />);
    await screen.findByText("Nessuna scansione disponibile.");

    fireEvent.click(screen.getByRole("button", { name: button }));

    const arpBusy = await screen.findByRole("button", { name: "Discovery in corso" });
    const fullBusy = screen.getByRole("button", { name: "Scansione in corso" });
    expect(arpBusy).toBeDisabled();
    expect(fullBusy).toBeDisabled();
    expect(mocks.triggerScan).toHaveBeenCalledWith("token", { scan_type: scanType });

    pending.resolve();

    expect(await screen.findByText("Snapshot #9")).toBeInTheDocument();
    expect(mocks.getScans).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.getByRole("button", { name: "Discovery ARP" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Scansione completa" })).toBeEnabled();
  });

  test("clears a previous load error after a successful reload", async () => {
    mocks.getScans.mockRejectedValueOnce(new Error("Prima")).mockResolvedValueOnce([]);
    mocks.triggerScan.mockResolvedValue(undefined);

    render(<NetworkScansPage />);
    expect(await screen.findByText("Prima")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Scansione completa" }));

    expect(await screen.findByText("Nessuna scansione disponibile.")).toBeInTheDocument();
    expect(screen.queryByText("Storico non disponibile")).not.toBeInTheDocument();
  });

  test.each([
    { name: "Error instance", rejection: new Error("Scanner occupato"), message: "Scanner occupato" },
    { name: "non-Error value", rejection: 42, message: "Errore durante l’avvio della scansione" },
  ])("shows the trigger error and re-enables the buttons ($name)", async ({ rejection, message }) => {
    mocks.getScans.mockResolvedValue([]);
    mocks.triggerScan.mockRejectedValue(rejection);

    render(<NetworkScansPage />);
    await screen.findByText("Nessuna scansione disponibile.");

    fireEvent.click(screen.getByRole("button", { name: "Discovery ARP" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Storico non disponibile")).toBeInTheDocument();
    expect(screen.queryByText("Nessuna scansione disponibile.")).not.toBeInTheDocument();
    expect(mocks.getScans).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Discovery ARP" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Scansione completa" })).toBeEnabled();
  });
});
