import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import NetworkAlertsPage from "@/app/network/alerts/page";
import { AppShellProvider } from "@/components/layout/app-shell-context";
import type { CurrentUser, NetworkAlert, NetworkAssignedUserSummary } from "@/types/api";

// Caratterizzazione della pagina Alert del modulo rete (R-F06dpre): KPI casi bypass,
// filtri, liste attive/archiviate e gestione caso. F06d: i KPI dei casi VPN / proxy
// bypass e ARP sono resi solo ad admin e super_admin.

const mocks = vi.hoisted(() => ({
  role: "admin" as string,
  getAlerts: vi.fn(),
  listAssignees: vi.fn(),
  updateAlert: vi.fn(),
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
  }: {
    children: (context: { token: string; currentUser: CurrentUser; grantedSectionKeys: string[] }) => ReactNode;
    title: string;
  }) => {
    const currentUser = {
      id: 1,
      username: "operatore",
      email: "operatore@example.local",
      role: mocks.role,
      is_active: true,
      module_ruolo: false,
      module_presenze: false,
      enabled_modules: ["rete"],
    } as unknown as CurrentUser;
    return (
      <AppShellProvider currentUser={currentUser} grantedSectionKeys={[]}>
        <main>
          <h1>{title}</h1>
          {children({ token: "token", currentUser, grantedSectionKeys: [] })}
        </main>
      </AppShellProvider>
    );
  },
}));

vi.mock("@/lib/api", () => ({
  getNetworkAlerts: (...args: unknown[]) => mocks.getAlerts(...args),
  listNetworkDeviceAssignees: (...args: unknown[]) => mocks.listAssignees(...args),
  updateNetworkAlert: (...args: unknown[]) => mocks.updateAlert(...args),
}));

function makeAlert(overrides: Partial<NetworkAlert> = {}): NetworkAlert {
  return {
    id: 1,
    device_id: null,
    scan_id: null,
    assigned_to_user_id: null,
    assigned_to_username: null,
    assigned_to_full_name: null,
    alert_type: "NEW_DEVICE",
    severity: "warning",
    status: "open",
    verification_status: "pending",
    title: "Alert generico",
    message: null,
    verification_notes: null,
    created_at: "2026-10-01T10:00:00Z",
    reviewed_at: null,
    acknowledged_at: null,
    ...overrides,
  };
}

const ASSIGNEES: NetworkAssignedUserSummary[] = [
  { id: 7, username: "mrossi", full_name: "Mario Rossi" } as NetworkAssignedUserSummary,
  { id: 8, username: "lbianchi", full_name: null } as NetworkAssignedUserSummary,
];

function kpiCard(label: string) {
  return screen.getByText(label).closest("button") as HTMLElement;
}

function kpiValue(label: string) {
  return within(kpiCard(label)).getByText(/^\d+$/).textContent;
}

function alertCard(title: string) {
  return screen.getByText(title).closest("article") as HTMLElement;
}

function selects() {
  const filters = screen.getByText("Filtri alert").closest("article") as HTMLElement;
  const [severity, type, verification, owner] = within(filters).getAllByRole("combobox");
  return { filters, severity, type, verification, owner };
}

async function renderPage(alerts: NetworkAlert[], assignees: NetworkAssignedUserSummary[] = ASSIGNEES) {
  mocks.getAlerts.mockResolvedValue(alerts);
  mocks.listAssignees.mockResolvedValue(assignees);
  render(<NetworkAlertsPage />);
  await waitFor(() => expect(mocks.getAlerts).toHaveBeenCalledWith("token"));
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  mocks.role = "admin";
  mocks.getAlerts.mockReset();
  mocks.listAssignees.mockReset();
  mocks.updateAlert.mockReset();
});

describe("NetworkAlertsPage loading", () => {
  test("loads alerts and assignees and shows empty lists", async () => {
    await renderPage([], []);

    expect(screen.getByRole("heading", { name: "Alert" })).toBeInTheDocument();
    expect(mocks.listAssignees).toHaveBeenCalledWith("token");
    expect(screen.getByText("Nessun alert in corso")).toBeInTheDocument();
    expect(screen.getByText("Nessun alert archiviato")).toBeInTheDocument();
    expect(kpiValue("Da assegnare")).toBe("0");
    expect(screen.queryByText("Alert non disponibili")).not.toBeInTheDocument();
  });

  test.each([
    [new Error("Backend giu"), "Backend giu"],
    ["boom", "Errore nel caricamento alert"],
  ])("shows load failures (%s)", async (failure, message) => {
    mocks.getAlerts.mockRejectedValue(failure);
    mocks.listAssignees.mockResolvedValue([]);
    render(<NetworkAlertsPage />);

    expect(await screen.findByText("Alert non disponibili")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });
});

describe("NetworkAlertsPage cards", () => {
  test("renders open, resolved and ignored alerts with owner, message, scan link and fallbacks", async () => {
    await renderPage([
      makeAlert({
        id: 1,
        title: "Device nuovo",
        message: "Visto in LAN",
        scan_id: 42,
        assigned_to_full_name: "Mario Rossi",
        assigned_to_username: "mrossi",
      }),
      makeAlert({ id: 2, title: "Device assente", status: "resolved", assigned_to_username: "lbianchi" }),
      makeAlert({ id: 3, title: "Alert ignorato", status: "ignored" }),
      makeAlert({ id: 4, title: "Senza owner" }),
    ]);

    const open = alertCard("Device nuovo");
    expect(within(open).getByText("Visto in LAN")).toBeInTheDocument();
    expect(within(open).getByText("Owner: Mario Rossi")).toBeInTheDocument();
    expect(within(open).getByText("Tipo: NEW_DEVICE")).toBeInTheDocument();
    expect(within(open).getByText("Verifica: pending")).toBeInTheDocument();
    expect(within(open).getByText(`Creato: ${new Date("2026-10-01T10:00:00Z").toLocaleString("it-IT")}`)).toBeInTheDocument();
    expect(within(open).getByRole("link", { name: "Snapshot #42" })).toHaveAttribute("href", "/network/scans/42");
    expect(within(open).getByRole("button", { name: "Segna risolto" })).toBeInTheDocument();
    expect(within(open).queryByText("Salva gestione caso")).not.toBeInTheDocument();

    const archived = alertCard("Device assente");
    expect(within(archived).getByText("Nessun dettaglio ulteriore.")).toBeInTheDocument();
    expect(within(archived).getByText("Owner: lbianchi")).toBeInTheDocument();
    expect(within(archived).queryByRole("button", { name: "Segna risolto" })).not.toBeInTheDocument();
    expect(within(archived).queryByRole("link")).not.toBeInTheDocument();

    expect(screen.queryByText("Alert ignorato")).not.toBeInTheDocument();
    expect(within(alertCard("Senza owner")).queryByText(/^Owner:/)).not.toBeInTheDocument();
  });

  test("resolves and ignores open alerts, disabling buttons while pending", async () => {
    let resolveUpdate!: (value: NetworkAlert) => void;
    mocks.updateAlert.mockReturnValueOnce(new Promise((resolve) => (resolveUpdate = resolve)));
    await renderPage([makeAlert({ id: 1, title: "Da chiudere" }), makeAlert({ id: 2, title: "Da ignorare" })]);

    fireEvent.click(within(alertCard("Da chiudere")).getByRole("button", { name: "Segna risolto" }));
    expect(mocks.updateAlert).toHaveBeenCalledWith("token", 1, { status: "resolved" });
    expect(within(alertCard("Da chiudere")).getByRole("button", { name: "Segna risolto" })).toBeDisabled();
    expect(within(alertCard("Da chiudere")).getByRole("button", { name: "Ignora" })).toBeDisabled();
    expect(within(alertCard("Da ignorare")).getByRole("button", { name: "Ignora" })).not.toBeDisabled();

    await act(async () => {
      resolveUpdate(makeAlert({ id: 1, title: "Da chiudere", status: "resolved" }));
    });
    const archivedList = screen.getByText("Archiviati").closest("section") as HTMLElement;
    expect(within(archivedList).getByText("Da chiudere")).toBeInTheDocument();

    mocks.updateAlert.mockResolvedValueOnce(makeAlert({ id: 2, title: "Da ignorare", status: "ignored" }));
    fireEvent.click(within(alertCard("Da ignorare")).getByRole("button", { name: "Ignora" }));
    await waitFor(() => expect(screen.queryByText("Da ignorare")).not.toBeInTheDocument());
    expect(mocks.updateAlert).toHaveBeenLastCalledWith("token", 2, { status: "ignored" });
  });

  test.each([
    [new Error("Update rifiutato"), "Update rifiutato"],
    [{}, "Errore aggiornamento alert"],
  ])("shows update failures and re-enables the buttons (%s)", async (failure, message) => {
    mocks.updateAlert.mockRejectedValue(failure);
    await renderPage([makeAlert({ id: 1, title: "Da chiudere" })]);

    fireEvent.click(within(alertCard("Da chiudere")).getByRole("button", { name: "Segna risolto" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(within(alertCard("Da chiudere")).getByRole("button", { name: "Segna risolto" })).not.toBeDisabled();
  });

  test("clears a previous load error after a successful update", async () => {
    mocks.getAlerts.mockResolvedValue([makeAlert({ id: 1, title: "Da chiudere" })]);
    mocks.listAssignees.mockResolvedValue([]);
    mocks.updateAlert.mockRejectedValueOnce(new Error("Prima prova fallita"));
    mocks.updateAlert.mockResolvedValueOnce(makeAlert({ id: 1, title: "Da chiudere", status: "resolved" }));
    render(<NetworkAlertsPage />);

    fireEvent.click(within(await screen.findByText("Da chiudere").then((el) => el.closest("article") as HTMLElement)).getByRole("button", { name: "Segna risolto" }));
    expect(await screen.findByText("Prima prova fallita")).toBeInTheDocument();
    fireEvent.click(within(alertCard("Da chiudere")).getByRole("button", { name: "Segna risolto" }));
    await waitFor(() => expect(screen.queryByText("Alert non disponibili")).not.toBeInTheDocument());
  });

  test("manages a bypass case with saved values as defaults", async () => {
    mocks.updateAlert.mockResolvedValue(
      makeAlert({ id: 5, alert_type: "VPN_BYPASS_SUSPECTED", title: "Bypass sospetto", verification_status: "confirmed" }),
    );
    await renderPage([
      makeAlert({
        id: 5,
        alert_type: "VPN_BYPASS_SUSPECTED",
        title: "Bypass sospetto",
        assigned_to_user_id: 7,
        verification_status: "investigating",
        verification_notes: "Nota salvata",
      }),
    ]);

    const card = alertCard("Bypass sospetto");
    const [assignee, classification] = within(card).getAllByRole("combobox");
    expect(assignee).toHaveValue("7");
    expect(within(assignee).getByRole("option", { name: "Mario Rossi" })).toBeInTheDocument();
    expect(within(assignee).getByRole("option", { name: "lbianchi" })).toBeInTheDocument();
    expect(classification).toHaveValue("investigating");
    expect(within(card).getByRole("textbox")).toHaveValue("Nota salvata");

    fireEvent.click(within(card).getByRole("button", { name: "Salva gestione caso" }));

    await waitFor(() =>
      expect(mocks.updateAlert).toHaveBeenCalledWith("token", 5, {
        assigned_to_user_id: null,
        verification_status: "investigating",
        verification_notes: "Nota salvata",
      }),
    );
  });

  test.each([
    "VPN_BYPASS_TRANSIENT_DEVICE",
    "ARP_EPHEMERAL_DEVICE",
    "ARP_MAC_CHANGE_SUSPECTED",
    "ARP_IP_ROTATION_SUSPECTED",
  ])("edits drafts for a %s case and saves them", async (alertType) => {
    mocks.updateAlert.mockResolvedValue(makeAlert({ id: 6, alert_type: alertType, title: "Caso" }));
    await renderPage([makeAlert({ id: 6, alert_type: alertType, title: "Caso" })]);

    const card = alertCard("Caso");
    const [assignee, classification] = within(card).getAllByRole("combobox");
    expect(assignee).toHaveValue("");
    expect(within(card).getByRole("textbox")).toHaveValue("");

    fireEvent.change(assignee, { target: { value: "8" } });
    fireEvent.change(classification, { target: { value: "false_positive" } });
    fireEvent.change(within(card).getByRole("textbox"), { target: { value: "Traffico atteso" } });
    expect(assignee).toHaveValue("8");
    expect(classification).toHaveValue("false_positive");

    fireEvent.click(within(card).getByRole("button", { name: "Salva gestione caso" }));

    await waitFor(() =>
      expect(mocks.updateAlert).toHaveBeenCalledWith("token", 6, {
        assigned_to_user_id: 8,
        verification_status: "false_positive",
        verification_notes: "Traffico atteso",
      }),
    );
  });

  test("disables only the pending case save and keeps edited classification and notes in the saved payload", async () => {
    let resolveUpdate!: (value: NetworkAlert) => void;
    mocks.updateAlert.mockReturnValueOnce(new Promise((resolve) => (resolveUpdate = resolve)));
    await renderPage([
      makeAlert({ id: 10, alert_type: "VPN_BYPASS_SUSPECTED", title: "Caso A", verification_notes: "Nota A" }),
      makeAlert({ id: 11, alert_type: "ARP_EPHEMERAL_DEVICE", title: "Caso B" }),
    ]);

    const card = alertCard("Caso A");
    const [, classification] = within(card).getAllByRole("combobox");
    fireEvent.change(classification, { target: { value: "tolerated" } });
    expect(within(card).getByRole("textbox")).toHaveValue("Nota A");
    fireEvent.click(within(card).getByRole("button", { name: "Salva gestione caso" }));

    expect(mocks.updateAlert).toHaveBeenCalledWith("token", 10, {
      assigned_to_user_id: null,
      verification_status: "tolerated",
      verification_notes: "Nota A",
    });
    expect(within(alertCard("Caso A")).getByRole("button", { name: "Salva gestione caso" })).toBeDisabled();
    expect(within(alertCard("Caso A")).getByRole("button", { name: "Segna risolto" })).toBeDisabled();
    expect(within(alertCard("Caso B")).getByRole("button", { name: "Salva gestione caso" })).not.toBeDisabled();

    await act(async () => {
      resolveUpdate(makeAlert({ id: 10, alert_type: "VPN_BYPASS_SUSPECTED", title: "Caso A", verification_status: "tolerated" }));
    });
    expect(within(alertCard("Caso A")).getByRole("button", { name: "Salva gestione caso" })).not.toBeDisabled();
  });

  test("saves an untouched case without notes as an empty string", async () => {
    mocks.updateAlert.mockResolvedValue(makeAlert({ id: 9, alert_type: "VPN_BYPASS_SUSPECTED", title: "Caso vuoto" }));
    await renderPage([makeAlert({ id: 9, alert_type: "VPN_BYPASS_SUSPECTED", title: "Caso vuoto", status: "resolved" })]);

    fireEvent.click(within(alertCard("Caso vuoto")).getByRole("button", { name: "Salva gestione caso" }));

    await waitFor(() =>
      expect(mocks.updateAlert).toHaveBeenCalledWith("token", 9, {
        assigned_to_user_id: null,
        verification_status: "pending",
        verification_notes: "",
      }),
    );
  });
});

describe("NetworkAlertsPage KPI and filters", () => {
  const ALERTS = [
    makeAlert({ id: 1, alert_type: "VPN_BYPASS_SUSPECTED", title: "Bypass libero", severity: "danger" }),
    makeAlert({
      id: 2,
      alert_type: "VPN_BYPASS_TRANSIENT_DEVICE",
      title: "Bypass indagine",
      assigned_to_user_id: 7,
      verification_status: "investigating",
    }),
    makeAlert({
      id: 3,
      alert_type: "ARP_EPHEMERAL_DEVICE",
      title: "ARP confermato",
      assigned_to_user_id: 8,
      verification_status: "confirmed",
    }),
    makeAlert({
      id: 4,
      alert_type: "ARP_MAC_CHANGE_SUSPECTED",
      title: "ARP falso positivo",
      assigned_to_user_id: 7,
      verification_status: "false_positive",
    }),
    makeAlert({ id: 5, alert_type: "ARP_IP_ROTATION_SUSPECTED", title: "ARP rotazione", assigned_to_user_id: 7 }),
    makeAlert({ id: 6, alert_type: "NEW_DEVICE", title: "Device nuovo", severity: "info", message: "Stampante ufficio" }),
  ];

  test("counts bypass cases per KPI and lists the alert types sorted", async () => {
    await renderPage(ALERTS);

    expect(kpiValue("Da assegnare")).toBe("1");
    expect(kpiValue("In Investigating")).toBe("1");
    expect(kpiValue("Confirmed")).toBe("1");
    expect(kpiValue("False Positive")).toBe("1");
    const { type, owner } = selects();
    expect(within(type).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Tutti i tipi",
      "ARP_EPHEMERAL_DEVICE",
      "ARP_IP_ROTATION_SUSPECTED",
      "ARP_MAC_CHANGE_SUSPECTED",
      "NEW_DEVICE",
      "VPN_BYPASS_SUSPECTED",
      "VPN_BYPASS_TRANSIENT_DEVICE",
    ]);
    expect(within(owner).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Tutti gli owner",
      "Non assegnati",
      "Mario Rossi",
      "lbianchi",
    ]);
  });

  test.each([
    ["Da assegnare", "", "unassigned", ["Bypass libero"]],
    ["In Investigating", "investigating", "", []],
    ["Confirmed", "confirmed", "", []],
    ["False Positive", "false_positive", "", []],
  ])("the %s KPI sets type, verification and owner filters", async (label, verification, owner, visible) => {
    await renderPage(ALERTS);

    fireEvent.click(kpiCard(label));

    const filters = selects();
    expect(filters.type).toHaveValue("VPN_BYPASS_SUSPECTED");
    expect(filters.verification).toHaveValue(verification);
    expect(filters.owner).toHaveValue(owner);
    for (const title of ["Bypass libero", "Bypass indagine", "ARP confermato", "Device nuovo"]) {
      if (visible.includes(title)) {
        expect(screen.getByText(title)).toBeInTheDocument();
      } else {
        expect(screen.queryByText(title)).not.toBeInTheDocument();
      }
    }
  });

  test("filters by severity, type, verification and owner", async () => {
    await renderPage(ALERTS);
    const filters = selects();

    fireEvent.change(filters.severity, { target: { value: "danger" } });
    expect(screen.getByText("Bypass libero")).toBeInTheDocument();
    expect(screen.queryByText("Device nuovo")).not.toBeInTheDocument();
    fireEvent.change(filters.severity, { target: { value: "" } });

    fireEvent.change(filters.type, { target: { value: "NEW_DEVICE" } });
    expect(screen.getByText("Device nuovo")).toBeInTheDocument();
    expect(screen.queryByText("Bypass libero")).not.toBeInTheDocument();
    expect(kpiValue("Da assegnare")).toBe("0");
    fireEvent.change(filters.type, { target: { value: "" } });

    fireEvent.change(filters.verification, { target: { value: "confirmed" } });
    expect(screen.getByText("ARP confermato")).toBeInTheDocument();
    expect(screen.queryByText("Bypass libero")).not.toBeInTheDocument();
    fireEvent.change(filters.verification, { target: { value: "" } });

    fireEvent.change(filters.owner, { target: { value: "unassigned" } });
    expect(screen.getByText("Bypass libero")).toBeInTheDocument();
    expect(screen.getByText("Device nuovo")).toBeInTheDocument();
    expect(screen.queryByText("ARP rotazione")).not.toBeInTheDocument();

    fireEvent.change(filters.owner, { target: { value: "7" } });
    expect(screen.getByText("Bypass indagine")).toBeInTheDocument();
    expect(screen.getByText("ARP rotazione")).toBeInTheDocument();
    expect(screen.queryByText("ARP confermato")).not.toBeInTheDocument();
    expect(screen.queryByText("Bypass libero")).not.toBeInTheDocument();
  });

  test("searches title, message, type and severity case-insensitively", async () => {
    await renderPage(ALERTS);
    const search = screen.getByPlaceholderText("Cerca per titolo, messaggio o tipo alert");

    fireEvent.change(search, { target: { value: "  STAMPANTE " } });
    expect(screen.getByText("Device nuovo")).toBeInTheDocument();
    expect(screen.queryByText("Bypass libero")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "arp_mac" } });
    expect(screen.getByText("ARP falso positivo")).toBeInTheDocument();
    expect(screen.queryByText("Device nuovo")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nessun risultato" } });
    expect(screen.getByText("Nessun alert in corso")).toBeInTheDocument();
  });
});

describe("NetworkAlertsPage role access to bypass KPIs (F06d)", () => {
  const VISIBLE_ALERTS = [
    makeAlert({ id: 6, alert_type: "NEW_DEVICE", title: "Device nuovo", severity: "info" }),
    makeAlert({ id: 7, alert_type: "MISSING_DEVICE", title: "Device assente", status: "resolved" }),
  ];

  test.each(["admin", "super_admin"])("%s sees the bypass KPI cards", async (role) => {
    mocks.role = role;
    await renderPage([...VISIBLE_ALERTS, makeAlert({ id: 1, alert_type: "VPN_BYPASS_SUSPECTED", title: "Bypass" })]);

    expect(kpiValue("Da assegnare")).toBe("1");
    expect(screen.getByText("Casi bypass ancora senza owner operativo.")).toBeInTheDocument();
  });

  test.each(["viewer", "operator", "reviewer", "hr_manager"])(
    "%s sees no bypass KPI and the page makes only the usual calls",
    async (role) => {
      mocks.role = role;
      await renderPage(VISIBLE_ALERTS);

      expect(screen.queryByText("Da assegnare")).not.toBeInTheDocument();
      expect(screen.queryByText("Casi bypass ancora senza owner operativo.")).not.toBeInTheDocument();
      expect(screen.getByText("Device nuovo")).toBeInTheDocument();
      expect(screen.getByText("Device assente")).toBeInTheDocument();
      expect(mocks.getAlerts).toHaveBeenCalledTimes(1);
      expect(mocks.listAssignees).toHaveBeenCalledTimes(1);
      expect(mocks.updateAlert).not.toHaveBeenCalled();
    },
  );
});
