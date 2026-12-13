import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import NetworkDeviceDetailPage from "@/app/network/devices/[id]/page";
import type { NetworkAssignedUserSummary, NetworkDevice } from "@/types/api";

// Caratterizzazione della pagina di dettaglio dispositivo del modulo rete (R278):
// caricamento, scheda identita, timeline, sorgenti, posizioni/storico e salvataggio
// dei metadati. I dati di tracking (traffic_summary / tracked_*_id) non sono resi.

const mocks = vi.hoisted(() => ({
  getDevice: vi.fn(),
  listAssignees: vi.fn(),
  updateDevice: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "42" }),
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
  getNetworkDevice: (...args: unknown[]) => mocks.getDevice(...args),
  listNetworkDeviceAssignees: (...args: unknown[]) => mocks.listAssignees(...args),
  updateNetworkDevice: (...args: unknown[]) => mocks.updateDevice(...args),
}));

function makeUser(overrides: Partial<NetworkAssignedUserSummary> = {}): NetworkAssignedUserSummary {
  return {
    id: 7,
    username: "mrossi",
    email: "mrossi@example.local",
    is_active: true,
    full_name: "Mario Rossi",
    office_location: null,
    phone_extension: "204",
    is_placeholder_profile: false,
    ...overrides,
  };
}

function fullDevice(overrides: Partial<NetworkDevice> = {}): NetworkDevice {
  return {
    id: 42,
    last_scan_id: 9,
    assigned_user_id: 7,
    ip_address: "192.168.1.10",
    mac_address: "AA:BB:CC:DD:EE:FF",
    hostname: "sw-core",
    hostname_source: "dns",
    display_name: "Switch Core",
    resolved_label: "Switch Core Piano Terra",
    label_source: "application_user",
    lifecycle_state: "active",
    asset_label: "SW-PT-01",
    vendor: "MikroTik",
    model_name: "CRS326",
    device_type: "switch",
    operating_system: "RouterOS",
    dns_name: "sw-core.local",
    location_hint: "CED piano terra",
    notes: "Rack A",
    is_known_device: true,
    metadata_sources: {
      dns: "sw-core.dns",
      mdns: "sw-core.mdns",
      netbios: "SWCORE",
      snmp: "public",
      http: "https:8443",
    },
    status: "online",
    is_monitored: true,
    open_ports: "22,443",
    retired_at: null,
    assigned_user: makeUser(),
    first_seen_at: "2026-09-01T08:00:00Z",
    last_seen_at: "2026-10-01T09:30:00Z",
    created_at: "2026-09-01T08:00:00Z",
    updated_at: "2026-10-01T09:30:00Z",
    positions: [
      {
        id: 3,
        device_id: 42,
        floor_plan_id: 5,
        x: 10,
        y: 20,
        label: "Rack principale",
        created_at: "2026-09-01T08:00:00Z",
        updated_at: "2026-09-01T08:00:00Z",
      },
    ],
    scan_history: [
      {
        scan_id: 9,
        observed_at: "2026-10-01T09:30:00Z",
        status: "online",
        hostname: "sw-core",
        ip_address: "192.168.1.10",
        mac_address: null,
        resolved_label: "Switch Core Piano Terra",
        label_source: "application_user",
        assigned_user_label: "Mario Rossi",
        open_ports: "22,443",
      },
    ],
    traffic_summary: null,
    ...overrides,
  };
}

function emptyDevice(overrides: Partial<NetworkDevice> = {}): NetworkDevice {
  return fullDevice({
    last_scan_id: null,
    assigned_user_id: null,
    mac_address: null,
    hostname: null,
    hostname_source: null,
    display_name: null,
    resolved_label: "",
    label_source: "hostname",
    asset_label: null,
    vendor: null,
    model_name: null,
    device_type: null,
    operating_system: null,
    dns_name: null,
    location_hint: null,
    notes: null,
    is_known_device: false,
    metadata_sources: null,
    status: "offline",
    is_monitored: false,
    open_ports: null,
    assigned_user: null,
    positions: [],
    scan_history: [],
    ...overrides,
  });
}

function field(label: string) {
  const term = screen.getAllByText(label, { selector: "dt" })[0];
  return term.nextElementSibling as HTMLElement;
}

function fieldTexts(dl: HTMLElement) {
  return Array.from(dl.querySelectorAll(":scope > div")).map((row) => [
    row.querySelector("dt")?.textContent,
    row.querySelector("dd")?.textContent,
  ]);
}

async function renderLoaded(device: NetworkDevice, users: NetworkAssignedUserSummary[] = []) {
  mocks.getDevice.mockResolvedValue(device);
  mocks.listAssignees.mockResolvedValue(users);
  render(<NetworkDeviceDetailPage />);
  await screen.findByText("Identità dispositivo");
  // Device and assignees load independently: wait for the assignee options too.
  await waitFor(() => {
    expect(screen.getByLabelText("Detentore").querySelectorAll("option")).toHaveLength(users.length + 1);
  });
}

describe("NetworkDeviceDetailPage", () => {
  beforeEach(() => {
    mocks.getDevice.mockReset();
    mocks.listAssignees.mockReset();
    mocks.updateDevice.mockReset();
  });

  test("mostra lo stato di caricamento e richiede dispositivo e assegnatari", async () => {
    mocks.getDevice.mockReturnValue(new Promise(() => undefined));
    mocks.listAssignees.mockReturnValue(new Promise(() => undefined));
    render(<NetworkDeviceDetailPage />);

    expect(screen.getByRole("heading", { name: "Dettaglio dispositivo" })).toBeInTheDocument();
    expect(screen.getByText("ID 42")).toBeInTheDocument();
    expect(screen.getByText("Caricamento dettaglio dispositivo.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getDevice).toHaveBeenCalledWith("token", 42));
    expect(mocks.listAssignees).toHaveBeenCalledWith("token");
  });

  test("mostra l'errore di caricamento con messaggio dell'Error", async () => {
    mocks.getDevice.mockRejectedValue(new Error("Dispositivo inesistente"));
    mocks.listAssignees.mockResolvedValue([]);
    render(<NetworkDeviceDetailPage />);

    expect(await screen.findByText("Dispositivo non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Dispositivo inesistente")).toBeInTheDocument();
  });

  test("usa il messaggio di default per errori di caricamento non Error", async () => {
    mocks.getDevice.mockResolvedValue(fullDevice());
    mocks.listAssignees.mockRejectedValue("boom");
    render(<NetworkDeviceDetailPage />);

    expect(await screen.findByText("Errore nel caricamento dispositivo")).toBeInTheDocument();
  });

  test("rende tutti i metadati di un dispositivo completo", async () => {
    await renderLoaded(fullDevice(), [makeUser()]);

    expect(screen.getByText("Switch Core Piano Terra", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("SW-PT-01", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Fonte label: utente applicativo")).toBeInTheDocument();
    expect(screen.queryByText("Rotamato", { selector: "span" })).not.toBeInTheDocument();
    const adminLink = screen.getByRole("link", { name: "Apri pagina admin" });
    expect(adminLink).toHaveAttribute("href", "https://192.168.1.10:8443/");
    expect(adminLink).toHaveAttribute("target", "_blank");
    expect(adminLink).toHaveAttribute("rel", "noreferrer");

    const identity = screen.getByText("Identità dispositivo").closest("article") as HTMLElement;
    expect(fieldTexts(identity.querySelector("dl") as HTMLElement)).toEqual([
      ["IP", "192.168.1.10 · Mario Rossi"],
      ["Nome assegnato", "Switch Core Piano Terra"],
      ["Label locale", "Switch Core"],
      ["Label dispositivo", "SW-PT-01"],
      ["MAC", "AA:BB:CC:DD:EE:FF"],
      ["DNS", "sw-core.local"],
      ["Sorgente nome", "dns"],
      ["Vendor", "MikroTik"],
      ["Modello", "CRS326"],
      ["Tipo dispositivo", "switch"],
      ["Sistema operativo", "RouterOS"],
      ["Porte aperte", "22,443"],
      ["Dispositivo conosciuto", "Si"],
      ["Utente associato", "Mario Rossi"],
      ["Ciclo di vita", "Attivo"],
      ["Data rotamazione", "n/d"],
      ["Interno", "204"],
      ["Stato profilo", "Attivo"],
      ["Pagina admin", "https://192.168.1.10:8443/"],
      ["Posizione", "CED piano terra"],
    ]);
    for (const row of identity.querySelectorAll("dd")) {
      expect(row.className).toBe(
        row.previousElementSibling?.textContent === "Pagina admin"
          ? "mt-1 break-all text-sm text-gray-800"
          : "mt-1 text-sm text-gray-800",
      );
    }
    expect(within(field("Pagina admin")).getByRole("link")).toHaveAttribute("href", "https://192.168.1.10:8443/");

    const timeline = screen.getByText("Timeline monitoraggio").closest("article") as HTMLElement;
    expect(fieldTexts(timeline.querySelector("dl") as HTMLElement)).toEqual([
      ["Prima rilevazione", new Date("2026-09-01T08:00:00Z").toLocaleString("it-IT")],
      ["Ultima rilevazione", new Date("2026-10-01T09:30:00Z").toLocaleString("it-IT")],
      ["Ultimo scan", "Snapshot #9"],
      ["Monitorato", "Si"],
    ]);

    const sources = screen.getByText("Sorgenti rilevazione").closest("article") as HTMLElement;
    const sourcesList = sources.querySelector("dl") as HTMLElement;
    expect(sourcesList.className).toBe("grid gap-4 md:grid-cols-2 xl:grid-cols-4");
    expect(fieldTexts(sourcesList)).toEqual([
      ["Hostname attivo", "sw-core"],
      ["Fonte hostname", "dns"],
      ["DNS", "sw-core.dns"],
      ["mDNS", "sw-core.mdns"],
      ["NetBIOS", "SWCORE"],
      ["SNMP community", "public"],
    ]);
    for (const term of sourcesList.querySelectorAll("dt")) {
      expect(term.className).toBe("label-caption");
    }

    expect(screen.getByText("Planimetria #5")).toBeInTheDocument();
    expect(screen.getByText("Coordinate: 10, 20")).toBeInTheDocument();
    expect(screen.getByText("Rack principale")).toBeInTheDocument();
    expect(screen.queryByText("Nessuna posizione registrata.")).not.toBeInTheDocument();
    expect(screen.getByText("Snapshot #9", { selector: "p.font-medium" })).toBeInTheDocument();
    expect(screen.getByText("Switch Core Piano Terra · 192.168.1.10 · 22,443")).toBeInTheDocument();
    expect(screen.queryByText("Nessuno snapshot disponibile.")).not.toBeInTheDocument();

    expect(screen.getByLabelText("Detentore")).toHaveValue("7");
    expect(screen.getByLabelText("Stato apparato")).toHaveValue("active");
    expect(screen.getByLabelText("Nome dispositivo")).toHaveValue("Switch Core");
    expect(screen.getByLabelText("Label dispositivo")).toHaveValue("SW-PT-01");
    expect(screen.getByLabelText("Modello")).toHaveValue("CRS326");
    expect(screen.getByLabelText("Tipo dispositivo")).toHaveValue("switch");
    expect(screen.getByLabelText("Sistema operativo")).toHaveValue("RouterOS");
    expect(screen.getByLabelText("Posizione / ufficio")).toHaveValue("CED piano terra");
    expect(screen.getByLabelText("Note")).toHaveValue("Rack A");
    expect(screen.getByLabelText("Dispositivo conosciuto")).toBeChecked();
    expect(screen.getByLabelText("Monitoraggio attivo")).toBeChecked();
  });

  test("usa i fallback n/d e le etichette alternative su un dispositivo vuoto", async () => {
    await renderLoaded(emptyDevice());

    expect(screen.getByText("192.168.1.10", { selector: "p.text-lg" })).toBeInTheDocument();
    expect(screen.getByText("Nessuna label assegnata")).toBeInTheDocument();
    expect(screen.getByText("Fonte label: hostname")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    const identity = screen.getByText("Identità dispositivo").closest("article") as HTMLElement;
    expect(fieldTexts(identity.querySelector("dl") as HTMLElement)).toEqual([
      ["IP", "192.168.1.10"],
      ["Nome assegnato", "n/d"],
      ["Label locale", "n/d"],
      ["Label dispositivo", "n/d"],
      ["MAC", "n/d"],
      ["DNS", "n/d"],
      ["Sorgente nome", "n/d"],
      ["Vendor", "n/d"],
      ["Modello", "n/d"],
      ["Tipo dispositivo", "n/d"],
      ["Sistema operativo", "n/d"],
      ["Porte aperte", "n/d"],
      ["Dispositivo conosciuto", "No"],
      ["Utente associato", "n/d"],
      ["Ciclo di vita", "Attivo"],
      ["Data rotamazione", "n/d"],
      ["Interno", "n/d"],
      ["Stato profilo", "n/d"],
      ["Pagina admin", "n/d"],
      ["Posizione", "n/d"],
    ]);
    expect(field("Ultimo scan")).toHaveTextContent("n/d");
    expect(field("Monitorato")).toHaveTextContent("No");

    const sources = screen.getByText("Sorgenti rilevazione").closest("article") as HTMLElement;
    expect(fieldTexts(sources.querySelector("dl") as HTMLElement)).toEqual([
      ["Hostname attivo", "n/d"],
      ["Fonte hostname", "n/d"],
      ["DNS", "n/d"],
      ["mDNS", "n/d"],
      ["NetBIOS", "n/d"],
      ["SNMP community", "n/d"],
    ]);
    expect(screen.getByText("Nessuna posizione registrata.")).toBeInTheDocument();
    expect(screen.getByText("Nessuno snapshot disponibile.")).toBeInTheDocument();

    expect(screen.getByLabelText("Detentore")).toHaveValue("");
    expect(screen.getByLabelText("Nome dispositivo")).toHaveValue("");
    expect(screen.getByLabelText("Note")).toHaveValue("");
    expect(screen.getByLabelText("Dispositivo conosciuto")).not.toBeChecked();
    expect(screen.getByLabelText("Monitoraggio attivo")).not.toBeChecked();
  });

  test("copre le fallback intermedie di etichette, DNS, utente e storico", async () => {
    await renderLoaded(
      emptyDevice({
        display_name: "Stampante",
        hostname: "prn-01",
        dns_name: "prn-01.local",
        metadata_sources: { mdns: "prn.mdns" },
        assigned_user: makeUser({ full_name: null, is_active: false, is_placeholder_profile: true, phone_extension: null }),
        positions: [
          {
            id: 4,
            device_id: 42,
            floor_plan_id: 6,
            x: 1,
            y: 2,
            label: null,
            created_at: "2026-09-01T08:00:00Z",
            updated_at: "2026-09-01T08:00:00Z",
          },
        ],
        scan_history: [
          {
            scan_id: 10,
            observed_at: "2026-10-02T09:30:00Z",
            status: "changed",
            hostname: null,
            ip_address: "192.168.1.11",
            mac_address: null,
            resolved_label: null,
            label_source: null,
            assigned_user_label: "Ufficio tecnico",
            open_ports: null,
          },
          {
            scan_id: 11,
            observed_at: "2026-10-03T09:30:00Z",
            status: "offline",
            hostname: "prn-01",
            ip_address: "192.168.1.12",
            mac_address: null,
            resolved_label: null,
            label_source: null,
            assigned_user_label: null,
            open_ports: null,
          },
          {
            scan_id: 12,
            observed_at: "2026-10-04T09:30:00Z",
            status: "offline",
            hostname: null,
            ip_address: "192.168.1.13",
            mac_address: null,
            resolved_label: null,
            label_source: null,
            assigned_user_label: null,
            open_ports: null,
          },
        ],
      }),
    );

    expect(screen.getByText("Stampante", { selector: "p.text-lg" })).toBeInTheDocument();
    expect(screen.getByText("prn-01.local", { selector: "p" })).toBeInTheDocument();
    expect(field("DNS")).toHaveTextContent("prn-01.local");
    const sources = screen.getByText("Sorgenti rilevazione").closest("article") as HTMLElement;
    expect(within(sources).getAllByText("prn-01.local", { selector: "dd" })).toHaveLength(1);
    expect(within(sources).getByText("prn.mdns")).toBeInTheDocument();
    expect(field("Utente associato")).toHaveTextContent("mrossiProfilo placeholder");
    expect(field("Stato profilo")).toHaveTextContent("Inattivo");
    expect(field("Interno")).toHaveTextContent("n/d");
    expect(screen.getByText("Etichetta non impostata")).toBeInTheDocument();
    expect(screen.getByText("Ufficio tecnico · 192.168.1.11 · porte n/d")).toBeInTheDocument();
    expect(screen.getByText("prn-01 · 192.168.1.12 · porte n/d")).toBeInTheDocument();
    expect(screen.getByText("192.168.1.13 · 192.168.1.13 · porte n/d")).toBeInTheDocument();
  });

  test("mostra lo stato rotamato con data e il fallback del nome hostname", async () => {
    await renderLoaded(
      emptyDevice({
        hostname: "old-pc",
        lifecycle_state: "retired",
        retired_at: "2026-10-05T12:00:00Z",
      }),
    );

    expect(screen.getByText("old-pc", { selector: "p.text-lg" })).toBeInTheDocument();
    expect(screen.getByText("Rotamato", { selector: "span" })).toBeInTheDocument();
    expect(field("Ciclo di vita")).toHaveTextContent("Rotamato");
    expect(field("Data rotamazione")).toHaveTextContent(new Date("2026-10-05T12:00:00Z").toLocaleString("it-IT"));
    expect(screen.getByLabelText("Stato apparato")).toHaveValue("retired");
    expect(screen.getByLabelText("Detentore")).toBeDisabled();
  });

  test("ordina gli assegnatari e marca gli inattivi", async () => {
    await renderLoaded(fullDevice(), [
      makeUser({ id: 9, username: "zeta", full_name: null, is_active: false }),
      makeUser({ id: 7, username: "mrossi", full_name: "Mario Rossi" }),
      makeUser({ id: 8, username: "anna", full_name: "Anna Bianchi" }),
      makeUser({ id: 10, username: "bruno", full_name: null }),
    ]);

    const options = within(screen.getByLabelText("Detentore")).getAllByRole("option");
    expect(options.map((option) => [option.getAttribute("value"), option.textContent])).toEqual([
      ["", "Nessun utente assegnato"],
      ["8", "Anna Bianchi"],
      ["10", "bruno"],
      ["7", "Mario Rossi"],
      ["9", "zeta · inattivo"],
    ]);
  });

  test("salva i metadati modificati e aggiorna la scheda", async () => {
    await renderLoaded(emptyDevice(), [makeUser({ id: 7 }), makeUser({ id: 8, username: "anna", full_name: "Anna" })]);
    let resolveUpdate: (value: NetworkDevice) => void = () => undefined;
    mocks.updateDevice.mockReturnValue(
      new Promise<NetworkDevice>((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    fireEvent.change(screen.getByLabelText("Detentore"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Nome dispositivo"), { target: { value: "PC Ufficio" } });
    fireEvent.change(screen.getByLabelText("Label dispositivo"), { target: { value: "PC-01" } });
    fireEvent.change(screen.getByLabelText("Modello"), { target: { value: "OptiPlex" } });
    fireEvent.change(screen.getByLabelText("Tipo dispositivo"), { target: { value: "workstation" } });
    fireEvent.change(screen.getByLabelText("Sistema operativo"), { target: { value: "Windows 11" } });
    fireEvent.change(screen.getByLabelText("Posizione / ufficio"), { target: { value: "Protocollo" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Nota" } });
    fireEvent.click(screen.getByLabelText("Dispositivo conosciuto"));
    fireEvent.click(screen.getByLabelText("Monitoraggio attivo"));
    fireEvent.click(screen.getByRole("button", { name: "Salva metadati" }));

    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sgancia utente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Segna come rotamato" })).toBeDisabled();
    expect(mocks.updateDevice).toHaveBeenCalledWith("token", 42, {
      display_name: "PC Ufficio",
      assigned_user_id: 8,
      lifecycle_state: "active",
      asset_label: "PC-01",
      location_hint: "Protocollo",
      notes: "Nota",
      model_name: "OptiPlex",
      device_type: "workstation",
      operating_system: "Windows 11",
      is_known_device: true,
      is_monitored: true,
    });

    resolveUpdate(fullDevice({ assigned_user_id: 8, display_name: "PC Ufficio" }));
    expect(await screen.findByText("Metadati dispositivo aggiornati.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva metadati" })).toBeEnabled();
    expect(screen.getByLabelText("Detentore")).toHaveValue("8");
    expect(field("Label locale")).toHaveTextContent("PC Ufficio");
  });

  test("invia null per i campi vuoti e azzera l'assegnatario se rotamato", async () => {
    await renderLoaded(fullDevice(), [makeUser({ id: 7 })]);
    mocks.updateDevice.mockResolvedValue(emptyDevice({ lifecycle_state: "retired" }));

    for (const label of ["Nome dispositivo", "Label dispositivo", "Modello", "Tipo dispositivo", "Sistema operativo", "Posizione / ufficio", "Note"]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "" } });
    }
    fireEvent.change(screen.getByLabelText("Stato apparato"), { target: { value: "retired" } });
    expect(screen.getByLabelText("Detentore")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Salva metadati" }));

    await screen.findByText("Metadati dispositivo aggiornati.");
    expect(mocks.updateDevice).toHaveBeenCalledWith("token", 42, {
      display_name: null,
      assigned_user_id: null,
      lifecycle_state: "retired",
      asset_label: null,
      location_hint: null,
      notes: null,
      model_name: null,
      device_type: null,
      operating_system: null,
      is_known_device: true,
      is_monitored: true,
    });
    expect(screen.getByLabelText("Detentore")).toHaveValue("");
    expect(screen.getByLabelText("Stato apparato")).toHaveValue("retired");
  });

  test("Sgancia utente e Segna come rotamato aggiornano il form senza salvare", async () => {
    await renderLoaded(fullDevice(), [makeUser({ id: 7 })]);
    mocks.updateDevice.mockResolvedValue(fullDevice());

    fireEvent.click(screen.getByRole("button", { name: "Segna come rotamato" }));
    expect(screen.getByLabelText("Detentore")).toHaveValue("");
    expect(screen.getByLabelText("Stato apparato")).toHaveValue("retired");

    fireEvent.click(screen.getByRole("button", { name: "Sgancia utente" }));
    expect(screen.getByLabelText("Detentore")).toHaveValue("");
    expect(screen.getByLabelText("Stato apparato")).toHaveValue("active");
    expect(mocks.updateDevice).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Salva metadati" }));
    await screen.findByText("Metadati dispositivo aggiornati.");
    expect(mocks.updateDevice.mock.calls[0][2]).toMatchObject({ assigned_user_id: null, lifecycle_state: "active" });
  });

  test("mostra l'errore di salvataggio dell'Error e quello di default", async () => {
    await renderLoaded(fullDevice());
    mocks.updateDevice.mockRejectedValueOnce(new Error("Salvataggio rifiutato"));
    fireEvent.click(screen.getByRole("button", { name: "Salva metadati" }));
    expect(await screen.findByText("Salvataggio rifiutato")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva metadati" })).toBeEnabled();

    mocks.updateDevice.mockRejectedValueOnce({ detail: "x" });
    fireEvent.click(screen.getByRole("button", { name: "Salva metadati" }));
    expect(await screen.findByText("Errore salvataggio dispositivo")).toBeInTheDocument();
    expect(screen.queryByText("Salvataggio rifiutato")).not.toBeInTheDocument();
    expect(screen.queryByText("Metadati dispositivo aggiornati.")).not.toBeInTheDocument();
  });
});
