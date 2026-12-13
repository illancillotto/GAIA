import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import NetworkScanDetailPage from "@/app/network/scans/[id]/page";
import type { NetworkScan, NetworkScanDetail, NetworkScanDevice, NetworkScanDiff, NetworkScanDiffEntry } from "@/types/api";

// Caratterizzazione della pagina di dettaglio snapshot del modulo rete (R360):
// caricamento, errori, audit, confronto/diff con filtri e dispositivi dello snapshot.

const mocks = vi.hoisted(() => ({
  params: { id: "5" },
  getScan: vi.fn(),
  getScans: vi.fn(),
  getDiff: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => mocks.params,
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
    breadcrumb,
  }: {
    children: (context: { token: string }) => ReactNode;
    title: string;
    breadcrumb: string;
  }) => (
    <main>
      <h1>{title}</h1>
      <p>{breadcrumb}</p>
      {children({ token: "token" })}
    </main>
  ),
}));

vi.mock("@/lib/api", () => ({
  getNetworkScan: (...args: unknown[]) => mocks.getScan(...args),
  getNetworkScans: (...args: unknown[]) => mocks.getScans(...args),
  getNetworkScanDiff: (...args: unknown[]) => mocks.getDiff(...args),
}));

function makeDevice(overrides: Partial<NetworkScanDevice> = {}): NetworkScanDevice {
  return {
    id: 1,
    scan_id: 5,
    device_id: null,
    ip_address: "10.0.0.1",
    mac_address: null,
    hostname: null,
    hostname_source: null,
    display_name: null,
    resolved_label: null,
    label_source: null,
    assigned_user_label: null,
    asset_label: null,
    vendor: null,
    model_name: null,
    device_type: null,
    operating_system: null,
    dns_name: null,
    location_hint: null,
    metadata_sources: null,
    status: "online",
    open_ports: null,
    observed_at: "2026-10-01T10:00:00Z",
    ...overrides,
  };
}

function makeScan(overrides: Partial<NetworkScan> = {}): NetworkScan {
  return {
    id: 5,
    network_range: "10.0.0.0/24",
    scan_type: "incremental",
    status: "completed",
    hosts_scanned: 254,
    active_hosts: 12,
    discovered_devices: 12,
    initiated_by: null,
    notes: null,
    started_at: "2026-10-01T10:00:00Z",
    completed_at: "2026-10-01T10:05:00Z",
    delta: { new_devices_count: 7, missing_devices_count: 8, changed_devices_count: 9 },
    ...overrides,
  };
}

const DEVICES: NetworkScanDevice[] = [
  makeDevice({ id: 11, resolved_label: "Router Core", ip_address: "10.0.0.1", mac_address: "AA:BB:CC", vendor: "Cisco", open_ports: "22,80" }),
  makeDevice({ id: 12, ip_address: "10.0.0.2", status: "offline", model_name: "PrinterX" }),
  makeDevice({ id: 13, display_name: "Stampante Piano", ip_address: "10.0.0.3" }),
  makeDevice({ id: 14, hostname: "solo-host", ip_address: "10.0.0.4", status: "offline" }),
];

function makeDetail(overrides: Partial<NetworkScanDetail> = {}): NetworkScanDetail {
  return { ...makeScan(), devices: DEVICES, ...overrides };
}

function makeChange(overrides: Partial<NetworkScanDiffEntry>): NetworkScanDiffEntry {
  return { key: "k", before: null, after: null, change_type: "new", ...overrides };
}

const DIFF: NetworkScanDiff = {
  from_scan_id: 3,
  to_scan_id: 5,
  summary: { new_devices_count: 41, missing_devices_count: 42, changed_devices_count: 43 },
  changes: [
    makeChange({ key: "k1", change_type: "new", after: makeDevice({ id: 21, resolved_label: "Alpha", ip_address: "10.1.1.1", mac_address: "11:22" }) }),
    makeChange({ key: "k2", change_type: "missing", before: makeDevice({ id: 22, hostname: "beta-host", ip_address: "10.1.1.2" }) }),
    makeChange({
      key: "k3",
      change_type: "changed",
      before: makeDevice({ id: 23, display_name: "Old" }),
      after: makeDevice({ id: 24, display_name: "Gamma", ip_address: "10.1.1.3" }),
    }),
    makeChange({ key: "k4", change_type: "changed" }),
    makeChange({ key: "k5", change_type: "new", after: makeDevice({ id: 25, ip_address: "10.1.1.5", vendor: "Ubiquiti" }) }),
  ],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function section(title: string): HTMLElement {
  return screen.getByText(title).closest("article") as HTMLElement;
}

async function renderLoaded() {
  render(<NetworkScanDetailPage />);
  await screen.findByText("4 variazioni mostrate");
  expect(mocks.getDiff).toHaveBeenCalledWith("token", 3, 5);
}

beforeEach(() => {
  mocks.params = { id: "5" };
  mocks.getScan.mockReset().mockResolvedValue(makeDetail());
  mocks.getScans.mockReset().mockResolvedValue([makeScan({ id: 5 }), makeScan({ id: 3 }), makeScan({ id: 2 })]);
  mocks.getDiff.mockReset().mockResolvedValue(DIFF);
});

describe("NetworkScanDetailPage", () => {
  test("shows the loading state until the snapshot loads", async () => {
    const pending = deferred<NetworkScanDetail>();
    mocks.getScan.mockReturnValue(pending.promise);
    render(<NetworkScanDetailPage />);

    expect(screen.getByText("Dettaglio snapshot")).toBeInTheDocument();
    expect(screen.getByText("Snapshot 5")).toBeInTheDocument();
    expect(screen.getByText("Caricamento snapshot in corso.")).toBeInTheDocument();

    pending.resolve(makeDetail());
    await screen.findByText("4 variazioni mostrate");
    expect(mocks.getScan).toHaveBeenCalledWith("token", 5);
    expect(mocks.getScans).toHaveBeenCalledWith("token");
  });

  test("renders snapshot metadata and audit fallbacks", async () => {
    await renderLoaded();

    expect(screen.getByText("Scansione #5")).toBeInTheDocument();
    const info = section("Informazioni snapshot");
    expect(within(info).getByText("10.0.0.0/24")).toBeInTheDocument();
    expect(within(info).getByText("incremental")).toBeInTheDocument();
    expect(within(info).getByText("254")).toBeInTheDocument();
    expect(within(info).getByText("12")).toBeInTheDocument();
    expect(within(info).getByText("7")).toBeInTheDocument();
    expect(within(info).getByText("8")).toBeInTheDocument();
    expect(within(info).getByText("completed")).toBeInTheDocument();

    const audit = section("Audit operativo");
    expect(within(audit).getByText(new Date("2026-10-01T10:00:00Z").toLocaleString("it-IT"))).toBeInTheDocument();
    expect(within(audit).getByText(new Date("2026-10-01T10:05:00Z").toLocaleString("it-IT"))).toBeInTheDocument();
    expect(within(audit).getByText("scheduler")).toBeInTheDocument();
    expect(within(audit).getByText("Nessuna nota registrata.")).toBeInTheDocument();
  });

  test("renders audit values when present", async () => {
    mocks.getScan.mockResolvedValue(makeDetail({ initiated_by: "mrossi", notes: "Scansione manuale" }));
    await renderLoaded();

    const audit = section("Audit operativo");
    expect(within(audit).getByText("mrossi")).toBeInTheDocument();
    expect(within(audit).getByText("Scansione manuale")).toBeInTheDocument();
  });

  test("renders the diff summary and changes, skipping entries without reference", async () => {
    await renderLoaded();

    const diff = section("Confronto snapshot");
    expect(within(diff).getByText("41")).toBeInTheDocument();
    expect(within(diff).getByText("42")).toBeInTheDocument();
    expect(within(diff).getByText("43")).toBeInTheDocument();
    expect(within(diff).getByText("Alpha")).toBeInTheDocument();
    expect(within(diff).getByText("10.1.1.1 · Alpha · 11:22")).toBeInTheDocument();
    expect(within(diff).getByText("beta-host")).toBeInTheDocument();
    expect(within(diff).getByText("10.1.1.2 · beta-host · MAC n/d")).toBeInTheDocument();
    expect(within(diff).getByText("Gamma")).toBeInTheDocument();
    expect(within(diff).queryByText("Old")).not.toBeInTheDocument();
    expect(within(diff).getByText("10.1.1.5")).toBeInTheDocument();
    expect(within(diff).getByText("10.1.1.5 · MAC n/d")).toBeInTheDocument();
    expect(within(diff).queryByText("Nessuna variazione corrisponde ai filtri selezionati.")).not.toBeInTheDocument();

    const options = within(diff).getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual([
      "Tutte le variazioni",
      "Nuovi",
      "Scomparsi",
      "Modificati",
      "Nessun confronto",
      "Snapshot #3",
      "Snapshot #2",
    ]);
  });

  test("filters diff changes by type and search", async () => {
    await renderLoaded();
    const diff = section("Confronto snapshot");
    const [typeSelect] = within(diff).getAllByRole("combobox");

    fireEvent.change(typeSelect, { target: { value: "new" } });
    expect(within(diff).getByText("2 variazioni mostrate")).toBeInTheDocument();
    expect(within(diff).queryByText("beta-host")).not.toBeInTheDocument();

    fireEvent.click(within(diff).getByRole("button", { name: "Scomparsi" }));
    expect(typeSelect).toHaveValue("missing");
    expect(within(diff).getByText("1 variazioni mostrate")).toBeInTheDocument();
    expect(within(diff).getByText("beta-host")).toBeInTheDocument();

    fireEvent.click(within(diff).getByRole("button", { name: "Tutti" }));
    const search = within(diff).getByPlaceholderText("Cerca nel diff per IP, MAC o nome");

    fireEvent.change(search, { target: { value: "   " } });
    expect(within(diff).getByText("4 variazioni mostrate")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "  UBIQUITI " } });
    expect(within(diff).getByText("1 variazioni mostrate")).toBeInTheDocument();
    expect(within(diff).getByText("10.1.1.5")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "11:22" } });
    expect(within(diff).getByText("1 variazioni mostrate")).toBeInTheDocument();
    expect(within(diff).getByText("Alpha")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nessuno" } });
    expect(within(diff).getByText("0 variazioni mostrate")).toBeInTheDocument();
    expect(within(diff).getByText("Nessuna variazione corrisponde ai filtri selezionati.")).toBeInTheDocument();
  });

  test("changes and clears the comparison snapshot", async () => {
    await renderLoaded();
    const diff = section("Confronto snapshot");
    const comparisonSelect = within(diff).getAllByRole("combobox")[1];
    expect(comparisonSelect).toHaveValue("3");

    fireEvent.change(comparisonSelect, { target: { value: "2" } });
    await waitFor(() => expect(mocks.getDiff).toHaveBeenCalledWith("token", 2, 5));
    await within(diff).findByText("4 variazioni mostrate");

    fireEvent.change(comparisonSelect, { target: { value: "" } });
    expect(await within(diff).findByText("Seleziona un altro snapshot per calcolare il diff.")).toBeInTheDocument();
    expect(mocks.getDiff).toHaveBeenCalledTimes(2);
  });

  test("skips the diff when no other snapshot exists", async () => {
    mocks.getScans.mockResolvedValue([makeScan({ id: 5 })]);
    render(<NetworkScanDetailPage />);

    expect(await screen.findByText("Seleziona un altro snapshot per calcolare il diff.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getScans).toHaveBeenCalled());
    expect(mocks.getDiff).not.toHaveBeenCalled();
    expect(screen.getAllByRole("combobox")[1]).toHaveValue("");
  });

  test("keeps the comparison when the scan id changes and skips the diff against itself", async () => {
    const { rerender } = render(<NetworkScanDetailPage />);
    await screen.findByText("4 variazioni mostrate");

    mocks.params = { id: "3" };
    mocks.getScan.mockResolvedValue(makeDetail({ id: 3 }));
    rerender(<NetworkScanDetailPage />);

    expect(await screen.findByText("Scansione #3")).toBeInTheDocument();
    expect(await screen.findByText("Seleziona un altro snapshot per calcolare il diff.")).toBeInTheDocument();
    expect(mocks.getScan).toHaveBeenLastCalledWith("token", 3);
    expect(mocks.getDiff).toHaveBeenCalledTimes(1);
  });

  test("renders snapshot devices and filters them by status and search", async () => {
    await renderLoaded();
    const devices = section("Dispositivi presenti nello snapshot");

    expect(within(devices).getByText("4 dispositivi mostrati")).toBeInTheDocument();
    expect(within(devices).getByText("Router Core")).toBeInTheDocument();
    expect(within(devices).getByText("10.0.0.1 · Router Core · AA:BB:CC · 22,80")).toBeInTheDocument();
    expect(within(devices).getByText("10.0.0.2")).toBeInTheDocument();
    expect(within(devices).getByText("10.0.0.2 · MAC n/d · porte n/d")).toBeInTheDocument();
    expect(within(devices).getByText("Stampante Piano")).toBeInTheDocument();
    expect(within(devices).getByText("solo-host")).toBeInTheDocument();

    const statusSelect = within(devices).getByRole("combobox");
    fireEvent.change(statusSelect, { target: { value: "offline" } });
    expect(within(devices).getByText("2 dispositivi mostrati")).toBeInTheDocument();
    expect(within(devices).queryByText("Router Core")).not.toBeInTheDocument();

    fireEvent.click(within(devices).getByRole("button", { name: "Online" }));
    expect(statusSelect).toHaveValue("online");
    expect(within(devices).getByText("2 dispositivi mostrati")).toBeInTheDocument();

    fireEvent.click(within(devices).getByRole("button", { name: "Tutti" }));
    const search = within(devices).getByPlaceholderText("Cerca per IP, MAC, nome o porte");

    fireEvent.change(search, { target: { value: "  " } });
    expect(within(devices).getByText("4 dispositivi mostrati")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "PRINTERX" } });
    expect(within(devices).getByText("1 dispositivi mostrati")).toBeInTheDocument();
    expect(within(devices).getByText("10.0.0.2")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "22,80" } });
    expect(within(devices).getByText("1 dispositivi mostrati")).toBeInTheDocument();
    expect(within(devices).getByText("Router Core")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nessuno" } });
    expect(within(devices).getByText("0 dispositivi mostrati")).toBeInTheDocument();
    expect(within(devices).getByText("Nessun dispositivo corrisponde ai filtri selezionati.")).toBeInTheDocument();
  });

  test("shows the snapshot load error message", async () => {
    mocks.getScan.mockRejectedValue(new Error("Snapshot 5 assente"));
    render(<NetworkScanDetailPage />);

    expect(await screen.findByText("Snapshot non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Snapshot 5 assente")).toBeInTheDocument();
    expect(mocks.getDiff).not.toHaveBeenCalled();
  });

  test("shows the snapshot load fallback for non-Error failures", async () => {
    mocks.getScans.mockRejectedValue("boom");
    render(<NetworkScanDetailPage />);

    expect(await screen.findByText("Errore nel caricamento snapshot")).toBeInTheDocument();
    expect(mocks.getDiff).not.toHaveBeenCalled();
  });

  test("shows the diff load error message", async () => {
    mocks.getDiff.mockRejectedValue(new Error("Diff non calcolabile"));
    render(<NetworkScanDetailPage />);

    expect(await screen.findByText("Diff non calcolabile")).toBeInTheDocument();
    expect(screen.getByText("Snapshot non disponibile")).toBeInTheDocument();
    expect(mocks.getDiff).toHaveBeenCalledWith("token", 3, 5);
  });

  test("shows the diff load fallback for non-Error failures", async () => {
    mocks.getDiff.mockRejectedValue("boom");
    render(<NetworkScanDetailPage />);

    expect(await screen.findByText("Errore nel caricamento diff snapshot")).toBeInTheDocument();
  });
});
