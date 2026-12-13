import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NetworkDevicesPage from "@/app/network/devices/page";
import type { NetworkDevice } from "@/types/api";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  getDevices: vi.fn(),
  bulkUpdate: vi.fn(),
  tableColumns: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => mocks.params,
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
      <span>{breadcrumb}</span>
      {children({ token: "token" })}
    </main>
  ),
}));

vi.mock("@/components/table/data-table", async () => {
  const actual = await vi.importActual<typeof import("@/components/table/data-table")>("@/components/table/data-table");
  return {
    DataTable: (props: Parameters<typeof actual.DataTable>[0]) => {
      mocks.tableColumns = props.columns as unknown[];
      return <actual.DataTable {...props} />;
    },
  };
});

vi.mock("@/components/network/network-device-modal", () => ({
  NetworkDeviceModal: ({
    token,
    deviceId,
    open,
    onClose,
    onUpdated,
  }: {
    token: string;
    deviceId: number | null;
    open: boolean;
    onClose: () => void;
    onUpdated: (device: NetworkDevice) => void;
  }) =>
    open ? (
      <div data-testid="device-modal">
        <span>
          Modal device {deviceId} ({token})
        </span>
        <button type="button" onClick={onClose}>
          Chiudi modal
        </button>
        <button
          type="button"
          onClick={() => onUpdated({ id: deviceId, resolved_label: `Aggiornato ${deviceId}` } as unknown as NetworkDevice)}
        >
          Aggiorna device
        </button>
      </div>
    ) : null,
}));

vi.mock("@/lib/api", () => ({
  getNetworkDevices: (...args: unknown[]) => mocks.getDevices(...args),
  bulkUpdateNetworkDevices: (...args: unknown[]) => mocks.bulkUpdate(...args),
}));

function device(overrides: Partial<NetworkDevice>): NetworkDevice {
  return {
    id: 1,
    ip_address: "192.168.1.10",
    mac_address: null,
    hostname: null,
    display_name: null,
    resolved_label: "",
    dns_name: null,
    device_type: null,
    vendor: null,
    model_name: null,
    status: "online",
    lifecycle_state: "active",
    assigned_user_id: null,
    assigned_user: null,
    asset_label: null,
    notes: null,
    is_known_device: false,
    metadata_sources: null,
    open_ports: null,
    last_seen_at: "",
    scan_history: [],
    ...overrides,
  } as unknown as NetworkDevice;
}

const LAST_ONLINE_SNAPSHOT = "2026-08-10T08:00:00Z";
const LAST_SEEN = "2026-08-11T09:30:00Z";

const inventory: NetworkDevice[] = [
  device({
    id: 1,
    ip_address: "192.168.1.20",
    resolved_label: "NAS Archivio",
    hostname: "nas01",
    status: "offline",
    mac_address: "aa:bb:cc:dd:ee:01",
    asset_label: "ASSET-01",
    notes: "Nota NAS",
    device_type: "storage",
    vendor: "Synology",
    model_name: "DS920",
    open_ports: "22,443",
    scan_history: [
      { status: "offline", observed_at: "2026-08-12T08:00:00Z" },
      { status: "online", observed_at: LAST_ONLINE_SNAPSHOT },
    ] as NetworkDevice["scan_history"],
    last_seen_at: LAST_SEEN,
  }),
  device({
    id: 2,
    ip_address: "192.168.1.5",
    display_name: "Stampante piano 1",
    resolved_label: "",
    status: "online",
    lifecycle_state: "retired",
    assigned_user: { id: 4, username: "mrossi", full_name: "Mario Rossi" } as NetworkDevice["assigned_user"],
    device_type: "printer",
    vendor: "HP",
  }),
  device({
    id: 3,
    ip_address: "192.168.1.7",
    resolved_label: "",
    status: "warning",
    metadata_sources: { discovery: "arp" },
    is_known_device: false,
    dns_name: "host-arp.local",
    vendor: "Cisco",
  }),
  device({
    id: 4,
    ip_address: "10.0.0.3",
    resolved_label: "Switch core",
    status: "offline",
    last_seen_at: LAST_SEEN,
    metadata_sources: { discovery: "arp" },
    is_known_device: true,
    assigned_user: { id: 5, username: "lbianchi", full_name: null } as unknown as NetworkDevice["assigned_user"],
    device_type: "printer",
  }),
  device({
    id: 5,
    ip_address: "10.0.0.4",
    resolved_label: "Host senza dati",
    status: "offline",
  }),
];

function setupDevices(items: NetworkDevice[] = inventory, total = 120) {
  mocks.getDevices.mockResolvedValue({ items, total });
}

function lastDevicesQuery(): Record<string, unknown> {
  return mocks.getDevices.mock.calls.at(-1)?.[1] as Record<string, unknown>;
}

async function waitForDeviceCalls(count: number) {
  await waitFor(() => expect(mocks.getDevices).toHaveBeenCalledTimes(count));
}

async function renderPage(expectedCalls = 1) {
  render(<NetworkDevicesPage />);
  await waitForDeviceCalls(expectedCalls);
  await screen.findByText(/visualizzati ·/);
}

function bodyRows(): HTMLElement[] {
  return within(screen.getByRole("table")).getAllByRole("row").slice(1);
}

function selectFor(firstOption: string): HTMLSelectElement {
  return screen.getByRole("option", { name: firstOption }).closest("select") as HTMLSelectElement;
}

const DEFAULT_QUERY = {
  search: undefined,
  status: undefined,
  lifecycle: undefined,
  assignment: undefined,
  known: undefined,
  vendor: undefined,
  deviceType: undefined,
  page: 1,
  pageSize: 50,
};

beforeEach(() => {
  mocks.params = new URLSearchParams();
  mocks.getDevices.mockReset();
  mocks.bulkUpdate.mockReset();
  mocks.tableColumns = [];
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("NetworkDevicesPage", () => {
  test("renders the inventory with default filters, sorted rows and cell fallbacks", async () => {
    setupDevices();
    await renderPage();

    expect(screen.getByRole("heading", { name: "Dispositivi" })).toBeInTheDocument();
    expect(screen.getByText("Inventario operativo dei dispositivi di rete rilevati dalle scansioni GAIA Rete.")).toBeInTheDocument();
    expect(screen.getByText("Lista")).toBeInTheDocument();
    expect(mocks.getDevices).toHaveBeenCalledWith("token", DEFAULT_QUERY);

    expect(screen.getByText("5 visualizzati · 120 totali")).toBeInTheDocument();
    expect(screen.getByText("La vista usa paginazione server-side e carica 50 dispositivi per pagina.")).toBeInTheDocument();
    expect(screen.getByText("0 selezionati")).toBeInTheDocument();
    expect(screen.getByText("Pagina 1 di 3")).toBeInTheDocument();

    const rowLabels = bodyRows().map((row) => within(row).getAllByRole("cell")[1].querySelector("p")?.textContent);
    expect(rowLabels).toEqual(["Stampante piano 1", "192.168.1.7", "Switch core", "Host senza dati", "NAS Archivio"]);

    const [printer, arp, switchRow, bare, nas] = bodyRows();
    expect(within(printer).getByText("Rotamato")).toBeInTheDocument();
    expect(within(printer).getByText("Utente mrossi")).toBeInTheDocument();
    expect(within(printer).getByText("Mario Rossi")).toBeInTheDocument();
    expect(within(printer).getByText("HP")).toBeInTheDocument();
    expect(within(printer).queryByText(/Ultimo online/)).not.toBeInTheDocument();

    expect(within(arp).getByText("Da ARP")).toBeInTheDocument();
    expect(within(arp).getByText("host-arp.local")).toBeInTheDocument();
    expect(within(arp).getByText("Cisco")).toBeInTheDocument();

    expect(within(switchRow).queryByText("Da ARP")).not.toBeInTheDocument();
    expect(within(switchRow).getByText("Utente lbianchi")).toBeInTheDocument();
    expect(within(switchRow).getAllByText("lbianchi").length).toBeGreaterThan(0);
    expect(
      within(switchRow).getByText(`Ultimo online: ${new Date(LAST_SEEN).toLocaleString("it-IT")}`),
    ).toBeInTheDocument();

    expect(within(bare).getByText("Host non risolto")).toBeInTheDocument();
    expect(within(bare).getByText("Ultimo online: n/d")).toBeInTheDocument();
    expect(within(bare).getAllByText("n/d").length).toBe(6);

    expect(within(nas).getAllByText("nas01").length).toBeGreaterThan(0);
    expect(
      within(nas).getByText(`Ultimo online: ${new Date(LAST_ONLINE_SNAPSHOT).toLocaleString("it-IT")}`),
    ).toBeInTheDocument();
    expect(within(nas).getByText("aa:bb:cc:dd:ee:01")).toBeInTheDocument();
    expect(within(nas).getByText("ASSET-01")).toBeInTheDocument();
    expect(within(nas).getByText("Nota NAS")).toBeInTheDocument();
    expect(within(nas).getByText("storage")).toBeInTheDocument();
    expect(within(nas).getByText("DS920")).toBeInTheDocument();
    expect(within(nas).getByText("22,443")).toBeInTheDocument();

    const typeSelect = selectFor("Tutti i tipi");
    expect(Array.from(typeSelect.options).map((option) => option.textContent)).toEqual(["Tutti i tipi", "printer", "storage"]);
    const vendorSelect = selectFor("Tutti i vendor");
    expect(Array.from(vendorSelect.options).map((option) => option.textContent)).toEqual([
      "Tutti i vendor",
      "Cisco",
      "HP",
      "Synology",
    ]);

    expect(screen.getByRole("button", { name: "Tutti" }).className).toBe(
      "rounded-lg px-3 py-2 text-sm font-medium transition bg-white text-gray-900 shadow-sm",
    );
    expect(screen.getByRole("button", { name: "Conosciuti" }).className).toBe(
      "rounded-lg px-3 py-2 text-sm font-medium transition text-gray-600 hover:text-gray-900",
    );
    expect(screen.getByRole("button", { name: "Segna come noti" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Apri primo selezionato" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Imposta location" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Aggiungi nota" })).toBeDisabled();
  });

  test("reads every filter from the URL and sends them to the API", async () => {
    mocks.params = new URLSearchParams({
      page: "2",
      search: "  srv  ",
      known: "arp_unknown",
      status: "offline",
      lifecycle: "retired",
      assignment: "assigned",
      type: "printer",
      vendor: "HP",
    });
    setupDevices();
    await renderPage(2);

    expect(mocks.getDevices).toHaveBeenNthCalledWith(1, "token", {
      search: "srv",
      status: "offline",
      lifecycle: "retired",
      assignment: "assigned",
      known: "arp_unknown",
      vendor: "HP",
      deviceType: "printer",
      page: 2,
      pageSize: 50,
    });
    // Before the first response total is 0, so the page clamp effect resets the URL page to 1.
    expect(mocks.getDevices.mock.calls[1][1]).toMatchObject({ search: "srv", known: "arp_unknown", page: 1 });
    expect(screen.getByPlaceholderText("Cerca per IP, hostname, MAC, label o note")).toHaveValue("  srv  ");
    expect(screen.getByRole("button", { name: "Da ARP" }).className).toBe(
      "rounded-lg px-3 py-2 text-sm font-medium transition bg-white text-orange-700 shadow-sm",
    );
    expect(screen.getByText("Pagina 1 di 3")).toBeInTheDocument();
  });

  test.each([
    [{ known: "known", lifecycle: "active", assignment: "unassigned" }, { known: "known", lifecycle: "active", assignment: "unassigned" }, "Conosciuti", "text-[#1D4E35]"],
    [{ known: "unknown" }, { known: "unknown", lifecycle: undefined, assignment: undefined }, "Sconosciuti", "text-amber-700"],
  ])("accepts URL filter values %o", async (params, expected, activeButton, activeClass) => {
    mocks.params = new URLSearchParams(params);
    setupDevices();
    await renderPage();

    expect(lastDevicesQuery()).toMatchObject(expected);
    expect(screen.getByRole("button", { name: activeButton }).className).toBe(
      `rounded-lg px-3 py-2 text-sm font-medium transition bg-white ${activeClass} shadow-sm`,
    );
  });

  test.each(["abc", "0", "-3"])("falls back to defaults for invalid URL values (page=%s)", async (rawPage) => {
    mocks.params = new URLSearchParams({ page: rawPage, known: "bogus", lifecycle: "bogus", assignment: "bogus" });
    setupDevices();
    await renderPage();

    expect(mocks.getDevices).toHaveBeenCalledWith("token", DEFAULT_QUERY);
    expect(mocks.getDevices).toHaveBeenCalledTimes(1);
  });

  test("clamps a URL page to the page count known before the first response", async () => {
    mocks.params = new URLSearchParams({ page: "5" });
    setupDevices(inventory, 60);
    await renderPage(2);

    expect(mocks.getDevices.mock.calls[0][1]).toMatchObject({ page: 5 });
    expect(mocks.getDevices.mock.calls[1][1]).toMatchObject({ page: 1 });
    expect(screen.getByText("Pagina 1 di 2")).toBeInTheDocument();
    expect(mocks.getDevices).toHaveBeenCalledTimes(2);
  });

  test("keeps a single page when the server returns no devices", async () => {
    setupDevices([], 0);
    await renderPage();

    expect(screen.getByText("0 visualizzati · 0 totali")).toBeInTheDocument();
    expect(screen.getByText("Nessun risultato")).toBeInTheDocument();
  });

  test("every filter control reloads from page 1 with the new value", async () => {
    setupDevices(inventory, 500);
    await renderPage();
    let calls = 1;
    await resetToPageTwo();

    async function expectReload(expected: Record<string, unknown>) {
      calls += 1;
      await waitForDeviceCalls(calls);
      expect(lastDevicesQuery()).toMatchObject({ ...expected, page: 1 });
      await screen.findByText(/visualizzati ·/);
    }

    async function resetToPageTwo() {
      fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
      calls += 1;
      await waitForDeviceCalls(calls);
      expect(lastDevicesQuery()).toMatchObject({ page: 2 });
    }

    fireEvent.click(screen.getByRole("button", { name: "Conosciuti" }));
    await expectReload({ known: "known" });
    await resetToPageTwo();
    fireEvent.click(screen.getByRole("button", { name: "Sconosciuti" }));
    await expectReload({ known: "unknown" });
    fireEvent.click(screen.getByRole("button", { name: "Da ARP" }));
    await expectReload({ known: "arp_unknown" });
    fireEvent.click(screen.getByRole("button", { name: "Tutti" }));
    await expectReload({ known: undefined });

    await resetToPageTwo();
    fireEvent.change(screen.getByPlaceholderText("Cerca per IP, hostname, MAC, label o note"), { target: { value: " nas " } });
    await expectReload({ search: "nas" });
    await resetToPageTwo();
    fireEvent.change(selectFor("Tutti gli stati"), { target: { value: "online" } });
    await expectReload({ status: "online" });
    await resetToPageTwo();
    fireEvent.change(selectFor("Tutti i cicli vita"), { target: { value: "retired" } });
    await expectReload({ lifecycle: "retired" });
    await resetToPageTwo();
    fireEvent.change(selectFor("Tutte le assegnazioni"), { target: { value: "unassigned" } });
    await expectReload({ assignment: "unassigned" });
    await resetToPageTwo();
    fireEvent.change(selectFor("Tutti i tipi"), { target: { value: "storage" } });
    await expectReload({ deviceType: "storage" });
    await resetToPageTwo();
    fireEvent.change(selectFor("Tutti i vendor"), { target: { value: "HP" } });
    await expectReload({ vendor: "HP" });

    expect(lastDevicesQuery()).toEqual({
      search: "nas",
      status: "online",
      lifecycle: "retired",
      assignment: "unassigned",
      known: undefined,
      vendor: "HP",
      deviceType: "storage",
      page: 1,
      pageSize: 50,
    });
  });

  test("moves between server pages", async () => {
    setupDevices(inventory, 120);
    await renderPage();

    expect(screen.getByRole("button", { name: "Precedente" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await waitForDeviceCalls(2);
    expect(lastDevicesQuery()).toMatchObject({ page: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await waitForDeviceCalls(3);
    expect(lastDevicesQuery()).toMatchObject({ page: 3 });
    expect(await screen.findByText("Pagina 3 di 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Successiva" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    await waitForDeviceCalls(4);
    expect(lastDevicesQuery()).toMatchObject({ page: 2 });
    expect(await screen.findByText("Pagina 2 di 3")).toBeInTheDocument();
  });

  test.each([
    [new Error("Backend non raggiungibile"), "Backend non raggiungibile"],
    ["boom", "Errore nel caricamento dispositivi"],
  ])("shows the load error %#", async (failure, message) => {
    mocks.getDevices.mockRejectedValue(failure);
    render(<NetworkDevicesPage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.getDevices).toHaveBeenCalledTimes(1);
    expect(screen.getByText("0 visualizzati · 0 totali")).toBeInTheDocument();
  });

  test("clears a previous load error after a successful reload", async () => {
    mocks.getDevices.mockRejectedValueOnce(new Error("Temporaneo")).mockResolvedValue({ items: inventory, total: 5 });
    render(<NetworkDevicesPage />);
    expect(await screen.findByText("Temporaneo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Conosciuti" }));
    await waitForDeviceCalls(2);
    expect(await screen.findByText("5 visualizzati · 5 totali")).toBeInTheDocument();
    expect(screen.queryByText("Temporaneo")).not.toBeInTheDocument();
  });

  test("selects devices, applies the bulk actions and resets the bulk inputs", async () => {
    setupDevices();
    await renderPage();

    const checkbox = (label: string) => screen.getByRole("checkbox", { name: `Seleziona dispositivo ${label}` });
    fireEvent.click(checkbox("NAS Archivio"));
    fireEvent.click(checkbox("192.168.1.5"));
    expect(screen.getByText("2 selezionati")).toBeInTheDocument();
    expect(checkbox("NAS Archivio")).toBeChecked();
    expect(screen.queryByTestId("device-modal")).not.toBeInTheDocument();
    fireEvent.click(checkbox("192.168.1.5"));
    expect(checkbox("192.168.1.5")).not.toBeChecked();
    expect(screen.getByText("1 selezionati")).toBeInTheDocument();

    mocks.bulkUpdate.mockResolvedValueOnce({
      updated_count: 1,
      items: [{ ...inventory[0], resolved_label: "NAS Censito" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Segna come noti" }));
    expect(screen.getByRole("button", { name: "Segna come noti" })).toBeDisabled();
    expect(await screen.findByText("1 dispositivi aggiornati.")).toBeInTheDocument();
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith("token", { device_ids: [1], is_known_device: true });
    expect(screen.getAllByText("NAS Censito").length).toBeGreaterThan(0);
    expect(screen.getByText("Stampante piano 1")).toBeInTheDocument();
    expect(screen.getByText("0 selezionati")).toBeInTheDocument();

    const locationInput = screen.getByPlaceholderText("Location comune");
    const noteInput = screen.getByPlaceholderText("Nota operativa da aggiungere");
    fireEvent.change(locationInput, { target: { value: "  Sala server  " } });
    fireEvent.change(noteInput, { target: { value: "  verificato  " } });
    expect(screen.getByRole("button", { name: "Imposta location" })).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleziona dispositivo 192.168.1.7" }));
    mocks.bulkUpdate.mockResolvedValueOnce({ updated_count: 1, items: [] });
    fireEvent.click(screen.getByRole("button", { name: "Imposta location" }));
    expect(await screen.findByText("1 dispositivi aggiornati.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.bulkUpdate).toHaveBeenCalledTimes(2));
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith("token", { device_ids: [3], location_hint: "Sala server" });
    await waitFor(() => expect(locationInput).toHaveValue(""));
    expect(noteInput).toHaveValue("  verificato  ");

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleziona dispositivo Switch core" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleziona dispositivo Host senza dati" }));
    mocks.bulkUpdate.mockResolvedValueOnce({ updated_count: 2, items: [] });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi nota" }));
    expect(await screen.findByText("2 dispositivi aggiornati.")).toBeInTheDocument();
    expect(mocks.bulkUpdate).toHaveBeenLastCalledWith("token", { device_ids: [4, 5], notes_append: "verificato" });
    await waitFor(() => expect(noteInput).toHaveValue(""));
    expect(screen.getByRole("button", { name: "Imposta location" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Aggiungi nota" })).toBeDisabled();
    expect(mocks.getDevices).toHaveBeenCalledTimes(1);
  });

  test.each([
    [new Error("Bulk rifiutato"), "Bulk rifiutato"],
    [{ status: 500 }, "Errore aggiornamento massivo dispositivi"],
  ])("shows bulk update failures %#", async (failure, message) => {
    setupDevices();
    await renderPage();

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleziona dispositivo NAS Archivio" }));
    mocks.bulkUpdate.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Segna come noti" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Segna come noti" })).not.toBeDisabled());
    expect(screen.getByText("1 selezionati")).toBeInTheDocument();
    expect(screen.queryByText(/dispositivi aggiornati/)).not.toBeInTheDocument();
  });

  test("opens, updates and closes the device modal", async () => {
    setupDevices();
    await renderPage();

    fireEvent.click(screen.getByText("Switch core"));
    expect(screen.getByText("Modal device 4 (token)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna device" }));
    expect(screen.getAllByText("Aggiornato 4").length).toBeGreaterThan(0);
    expect(screen.getAllByText("NAS Archivio").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi modal" }));
    expect(screen.queryByTestId("device-modal")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleziona dispositivo Host senza dati" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleziona dispositivo NAS Archivio" }));
    fireEvent.click(screen.getByRole("button", { name: "Apri primo selezionato" }));
    expect(screen.getByText("Modal device 5 (token)")).toBeInTheDocument();
    expect(mocks.getDevices).toHaveBeenCalledTimes(1);
  });

  test("column definitions keep accessor, sorting and IP ordering contracts", async () => {
    setupDevices();
    await renderPage();

    type Column = ColumnDef<NetworkDevice> & {
      id?: string;
      accessorFn?: (row: NetworkDevice, index: number) => unknown;
      sortingFn?: (left: { original: NetworkDevice }, right: { original: NetworkDevice }) => number;
    };
    const columns = mocks.tableColumns as Column[];
    expect(columns.map((column) => column.id ?? (column as { accessorKey?: string }).accessorKey)).toEqual([
      "select",
      "host",
      "status_order",
      "ip_address_order",
      "mac_address",
      "asset_label",
      "notes",
      "device_type",
      "model_name",
      "open_ports",
    ]);
    const [, host, status, ip] = columns;
    const row = (overrides: Partial<NetworkDevice>) => ({ original: device(overrides) });

    expect(host.accessorFn?.(device({ resolved_label: "Label" }), 0)).toBe("Label");
    expect(host.accessorFn?.(device({ display_name: "Display" }), 0)).toBe("Display");
    expect(host.accessorFn?.(device({ hostname: "host" }), 0)).toBe("host");
    expect(host.accessorFn?.(device({ ip_address: "10.0.0.9" }), 0)).toBe("10.0.0.9");
    expect(host.sortingFn?.(row({ resolved_label: "beta" }), row({ display_name: "Alfa" }))).toBeGreaterThan(0);
    expect(host.sortingFn?.(row({ hostname: "zeta" }), row({ ip_address: "10.0.0.1" }))).toBeGreaterThan(0);
    expect(host.sortingFn?.(row({ hostname: "SAME" }), row({ display_name: "same" }))).toBe(0);
    expect(host.sortingFn?.(row({ ip_address: "10.0.0.1" }), row({ hostname: "zeta" }))).toBeLessThan(0);

    expect(status.accessorFn?.(device({ status: "online" }), 0)).toBe(0);
    expect(status.accessorFn?.(device({ status: "warning" }), 0)).toBe(1);
    expect(status.accessorFn?.(device({ status: "offline" }), 0)).toBe(2);
    expect(status.accessorFn?.(device({ status: "unknown" }), 0)).toBe(2);
    expect(status.sortingFn?.(row({ status: "warning" }), row({ status: "online" }))).toBe(1);

    expect(ip.accessorFn?.(device({ ip_address: "10.0.0.1" }), 0)).toBe(167772161);
    expect(ip.accessorFn?.(device({ ip_address: "255.255.255.255" }), 0)).toBe(4294967295);
    for (const invalid of ["10.0.0", "10.0.0.1.2", "10.0.a.1", "10.0.0.256", "10.-1.0.1"]) {
      expect(ip.accessorFn?.(device({ ip_address: invalid }), 0)).toBe(Number.MAX_SAFE_INTEGER);
    }
    expect(ip.sortingFn?.(row({ ip_address: "10.0.0.2" }), row({ ip_address: "10.0.0.10" }))).toBe(-8);
  });
});
