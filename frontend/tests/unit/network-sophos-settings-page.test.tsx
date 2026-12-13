import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NetworkSophosSettingsPage from "@/app/network/sophos/page";
import { formatDateTime } from "@/lib/presentation";
import type { NetworkSophosConfig } from "@/types/api";

// Caratterizzazione della pagina Runtime Sophos: API mockate, nessun firewall reale.

const mocks = vi.hoisted(() => ({
  role: "admin" as string,
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
  }: {
    children: (context: { token: string; currentUser: unknown }) => ReactNode;
    title: string;
  }) => (
    <main>
      <h1>{title}</h1>
      {children({ token: "token", currentUser: { id: 1, username: "operatore", role: mocks.role } })}
    </main>
  ),
}));

vi.mock("@/lib/api", () => ({
  getNetworkSophosConfig: (...args: unknown[]) => mocks.getConfig(...args),
  updateNetworkSophosConfig: (...args: unknown[]) => mocks.updateConfig(...args),
}));

function makeConfig(overrides: Partial<NetworkSophosConfig> = {}): NetworkSophosConfig {
  return {
    syslog_enabled: true,
    snmp_enabled: false,
    operation_window_enabled: true,
    operation_start_hour: 20,
    operation_end_hour: 5,
    operation_timezone: "Europe/Rome",
    is_within_window: true,
    syslog_effective_enabled: true,
    snmp_effective_enabled: false,
    updated_at: "2026-10-01T08:00:00Z",
    ...overrides,
  };
}

function checkbox(name: string): HTMLInputElement {
  return screen.getByRole("checkbox", { name }) as HTMLInputElement;
}

function select(name: string): HTMLSelectElement {
  return screen.getByRole("combobox", { name }) as HTMLSelectElement;
}

function timezoneInput(): HTMLInputElement {
  return screen.getByRole("textbox", { name: "Timezone operativa" }) as HTMLInputElement;
}

function saveButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: /Salva configurazione|Salvataggio\.\.\./ }) as HTMLButtonElement;
}

function formControls(): HTMLInputElement[] {
  return [
    checkbox("Syslog abilitato"),
    checkbox("SNMP abilitato"),
    checkbox("Elabora solo nella finestra oraria configurata"),
    select("Ora inizio") as unknown as HTMLInputElement,
    select("Ora fine") as unknown as HTMLInputElement,
    timezoneInput(),
  ];
}

async function renderLoaded(config: NetworkSophosConfig = makeConfig()) {
  mocks.getConfig.mockResolvedValueOnce(config);
  render(<NetworkSophosSettingsPage />);
  await waitFor(() => expect(checkbox("Syslog abilitato").disabled).toBe(mocks.role !== "admin" && mocks.role !== "super_admin"));
  await screen.findByText(/Ultimo aggiornamento/);
}

beforeEach(() => {
  mocks.role = "admin";
  mocks.getConfig.mockReset();
  mocks.updateConfig.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("NetworkSophosSettingsPage", () => {
  test("renders the loaded configuration and effective status for an admin", async () => {
    await renderLoaded();

    expect(mocks.getConfig).toHaveBeenCalledWith("token");
    expect(screen.getByRole("heading", { level: 1, name: "Runtime Sophos" })).toBeTruthy();
    expect(checkbox("Syslog abilitato").checked).toBe(true);
    expect(checkbox("SNMP abilitato").checked).toBe(false);
    expect(checkbox("Elabora solo nella finestra oraria configurata").checked).toBe(true);
    expect(select("Ora inizio").value).toBe("20");
    expect(select("Ora fine").value).toBe("5");
    expect(select("Ora inizio").options).toHaveLength(24);
    expect(select("Ora inizio").options[0].textContent).toBe("00:00");
    expect(select("Ora fine").options[23].textContent).toBe("23:00");
    expect(timezoneInput().value).toBe("Europe/Rome");
    for (const control of formControls()) {
      expect(control.disabled).toBe(false);
    }
    expect(saveButton().disabled).toBe(true);
    expect(screen.queryByText("Solo admin e super admin possono modificare questa configurazione.")).toBeNull();

    expect(screen.getByText("20:00-05:00 Europe/Rome")).toBeTruthy();
    expect(screen.getByText("Siamo dentro la finestra: i servizi abilitati possono elaborare.")).toBeTruthy();
    const syslogValue = screen.getAllByText("Attivo");
    expect(syslogValue).toHaveLength(1);
    expect(syslogValue[0].className).toContain("text-emerald-700");
    const snmpValue = screen.getAllByText("Sospeso");
    expect(snmpValue).toHaveLength(1);
    expect(snmpValue[0].className).toContain("text-amber-700");
    expect(screen.getByText("Toggle acceso.")).toBeTruthy();
    expect(screen.getByText("Toggle spento.")).toBeTruthy();
    expect(
      screen.getByText(`Ultimo aggiornamento: ${formatDateTime("2026-10-01T08:00:00Z")}.`),
    ).toBeTruthy();
    expect(screen.queryByText("Errore configurazione")).toBeNull();
  });

  test.each([
    {
      label: "outside the window",
      overrides: { is_within_window: false },
      windowText: "20:00-05:00 Europe/Rome",
      copy: "Siamo fuori finestra: syslog viene ignorato e SNMP non polla.",
    },
    {
      label: "window disabled",
      overrides: { operation_window_enabled: false },
      windowText: "Sempre attiva",
      copy: "La finestra oraria e disabilitata: contano solo i toggle dei servizi.",
    },
  ])("describes the effective window when $label", async ({ overrides, windowText, copy }) => {
    await renderLoaded(makeConfig(overrides));

    expect(screen.getByText(windowText)).toBeTruthy();
    expect(screen.getByText(copy)).toBeTruthy();
  });

  test("shows the inverse service states and the initial configuration note", async () => {
    await renderLoaded(
      makeConfig({
        syslog_enabled: false,
        snmp_enabled: true,
        syslog_effective_enabled: false,
        snmp_effective_enabled: true,
        updated_at: null,
      }),
    );

    expect(screen.getByText("Attivo").className).toContain("text-emerald-700");
    expect(screen.getByText("Sospeso").className).toContain("text-amber-700");
    expect(screen.getByText("Toggle acceso.")).toBeTruthy();
    expect(screen.getByText("Toggle spento.")).toBeTruthy();
    expect(
      screen.getByText("Ultimo aggiornamento: configurazione iniziale non ancora modificata."),
    ).toBeTruthy();
  });

  test("keeps the controls disabled with defaults while loading", async () => {
    mocks.getConfig.mockReturnValueOnce(new Promise(() => undefined));
    render(<NetworkSophosSettingsPage />);

    expect(checkbox("Syslog abilitato").checked).toBe(false);
    expect(checkbox("SNMP abilitato").checked).toBe(false);
    expect(checkbox("Elabora solo nella finestra oraria configurata").checked).toBe(false);
    expect(select("Ora inizio").value).toBe("19");
    expect(select("Ora fine").value).toBe("4");
    expect(timezoneInput().value).toBe("Europe/Rome");
    for (const control of formControls()) {
      expect(control.disabled).toBe(true);
    }
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByText("Sempre attiva")).toBeTruthy();
    expect(screen.getByText("La finestra oraria e disabilitata: contano solo i toggle dei servizi.")).toBeTruthy();
    expect(screen.getAllByText("Sospeso")).toHaveLength(2);
    expect(screen.getAllByText("Toggle spento.")).toHaveLength(2);
    expect(screen.queryByText("Attivo")).toBeNull();
    expect(
      screen.getByText("Ultimo aggiornamento: configurazione iniziale non ancora modificata."),
    ).toBeTruthy();
  });

  test.each([
    { label: "an Error", rejection: new Error("Config non raggiungibile"), message: "Config non raggiungibile" },
    { label: "a non-Error value", rejection: "boom", message: "Impossibile caricare la configurazione Sophos" },
  ])("shows the load error for $label and ignores edits without a form", async ({ rejection, message }) => {
    mocks.getConfig.mockRejectedValueOnce(rejection);
    render(<NetworkSophosSettingsPage />);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText("Errore configurazione")).toBeTruthy();
    expect(select("Ora inizio").value).toBe("19");
    for (const control of formControls()) {
      expect(control.disabled).toBe(false);
    }
    expect(saveButton().disabled).toBe(true);

    fireEvent.click(checkbox("Syslog abilitato"));
    fireEvent.click(checkbox("SNMP abilitato"));
    fireEvent.click(checkbox("Elabora solo nella finestra oraria configurata"));
    fireEvent.change(select("Ora inizio"), { target: { value: "7" } });
    fireEvent.change(select("Ora fine"), { target: { value: "8" } });
    fireEvent.change(timezoneInput(), { target: { value: "UTC" } });

    expect(checkbox("Syslog abilitato").checked).toBe(false);
    expect(select("Ora inizio").value).toBe("19");
    expect(select("Ora fine").value).toBe("4");
    expect(timezoneInput().value).toBe("Europe/Rome");
    expect(saveButton().disabled).toBe(true);
    expect(mocks.updateConfig).not.toHaveBeenCalled();
  });

  test.each(["operator", "viewer"])("blocks edits for the %s role", async (role) => {
    mocks.role = role;
    await renderLoaded();

    for (const control of formControls()) {
      expect(control.disabled).toBe(true);
    }
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByText("Solo admin e super admin possono modificare questa configurazione.")).toBeTruthy();
  });

  test("lets a super admin edit the configuration", async () => {
    mocks.role = "super_admin";
    await renderLoaded();

    expect(checkbox("Syslog abilitato").disabled).toBe(false);
    expect(screen.queryByText("Solo admin e super admin possono modificare questa configurazione.")).toBeNull();
  });

  test.each([
    { field: "syslog", act: () => fireEvent.click(checkbox("Syslog abilitato")), undo: () => fireEvent.click(checkbox("Syslog abilitato")) },
    { field: "snmp", act: () => fireEvent.click(checkbox("SNMP abilitato")), undo: () => fireEvent.click(checkbox("SNMP abilitato")) },
    {
      field: "window",
      act: () => fireEvent.click(checkbox("Elabora solo nella finestra oraria configurata")),
      undo: () => fireEvent.click(checkbox("Elabora solo nella finestra oraria configurata")),
    },
    {
      field: "start hour",
      act: () => fireEvent.change(select("Ora inizio"), { target: { value: "7" } }),
      undo: () => fireEvent.change(select("Ora inizio"), { target: { value: "20" } }),
    },
    {
      field: "end hour",
      act: () => fireEvent.change(select("Ora fine"), { target: { value: "9" } }),
      undo: () => fireEvent.change(select("Ora fine"), { target: { value: "5" } }),
    },
    {
      field: "timezone",
      act: () => fireEvent.change(timezoneInput(), { target: { value: "UTC" } }),
      undo: () => fireEvent.change(timezoneInput(), { target: { value: "Europe/Rome" } }),
    },
  ])("marks the form dirty when the $field field changes and clean when reverted", async ({ act, undo }) => {
    await renderLoaded();

    act();
    expect(saveButton().disabled).toBe(false);
    undo();
    expect(saveButton().disabled).toBe(true);
  });

  test("saves the edited configuration with the trimmed timezone", async () => {
    let resolveSave: (value: NetworkSophosConfig) => void = () => undefined;
    mocks.updateConfig.mockReturnValueOnce(
      new Promise<NetworkSophosConfig>((resolve) => {
        resolveSave = resolve;
      }),
    );
    await renderLoaded();

    fireEvent.click(checkbox("Syslog abilitato"));
    fireEvent.click(checkbox("SNMP abilitato"));
    fireEvent.click(checkbox("Elabora solo nella finestra oraria configurata"));
    fireEvent.change(select("Ora inizio"), { target: { value: "7" } });
    fireEvent.change(select("Ora fine"), { target: { value: "18" } });
    fireEvent.change(timezoneInput(), { target: { value: "  UTC  " } });
    expect(timezoneInput().value).toBe("  UTC  ");
    fireEvent.click(saveButton());

    expect(mocks.updateConfig).toHaveBeenCalledTimes(1);
    const [token, payload] = mocks.updateConfig.mock.calls[0];
    expect(token).toBe("token");
    expect(payload).toEqual({
      syslog_enabled: false,
      snmp_enabled: true,
      operation_window_enabled: false,
      operation_start_hour: 7,
      operation_end_hour: 18,
      operation_timezone: "UTC",
    });
    expect(Object.keys(payload)).toEqual([
      "syslog_enabled",
      "snmp_enabled",
      "operation_window_enabled",
      "operation_start_hour",
      "operation_end_hour",
      "operation_timezone",
    ]);
    expect(screen.getByRole("button", { name: "Salvataggio..." }).hasAttribute("disabled")).toBe(true);
    for (const control of formControls()) {
      expect(control.disabled).toBe(true);
    }

    resolveSave(
      makeConfig({
        syslog_enabled: false,
        snmp_enabled: true,
        operation_window_enabled: false,
        operation_start_hour: 7,
        operation_end_hour: 18,
        operation_timezone: "UTC",
        updated_at: null,
      }),
    );

    expect(await screen.findByText("Configurazione Sophos aggiornata.")).toBeTruthy();
    expect(saveButton().textContent).toBe("Salva configurazione");
    expect(saveButton().disabled).toBe(true);
    expect(timezoneInput().value).toBe("UTC");
    expect(select("Ora fine").value).toBe("18");
    expect(screen.getByText("Sempre attiva")).toBeTruthy();
  });

  test.each([
    { label: "an Error", rejection: new Error("Salvataggio rifiutato"), message: "Salvataggio rifiutato" },
    { label: "a non-Error value", rejection: { detail: "x" }, message: "Impossibile salvare la configurazione Sophos" },
  ])("shows the save error for $label and clears the previous success", async ({ rejection, message }) => {
    mocks.updateConfig.mockResolvedValueOnce(makeConfig({ snmp_enabled: true })).mockRejectedValueOnce(rejection);
    await renderLoaded();

    fireEvent.click(checkbox("SNMP abilitato"));
    fireEvent.click(saveButton());
    expect(await screen.findByText("Configurazione Sophos aggiornata.")).toBeTruthy();

    fireEvent.click(checkbox("SNMP abilitato"));
    fireEvent.click(saveButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText("Errore configurazione")).toBeTruthy();
    expect(screen.queryByText("Configurazione Sophos aggiornata.")).toBeNull();
    expect(saveButton().textContent).toBe("Salva configurazione");
    expect(saveButton().disabled).toBe(false);
    expect(checkbox("SNMP abilitato").checked).toBe(false);
  });
});
