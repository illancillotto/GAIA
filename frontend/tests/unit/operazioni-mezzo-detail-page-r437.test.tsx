import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import MezzoDetailPage from "@/app/operazioni/mezzi/[id]/page";

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  getVehicleFuelLogs: vi.fn(),
  queueSingleVehicleAutodocSync: vi.fn(),
  updateVehicle: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => mocks);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "veh-1" }),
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
    breadcrumb?: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p>{breadcrumb}</p>
      {children()}
    </section>
  ),
}));

vi.mock("@/components/operazioni/collection-layout", () => ({
  OperazioniBreadcrumb: ({ items }: { items: Array<{ label: string; href?: string }> }) => (
    <nav data-testid="breadcrumb">{items.map((item) => `${item.label}|${item.href ?? ""}`).join(" > ")}</nav>
  ),
  OperazioniCollectionPanel: ({
    title,
    description,
    count,
    children,
  }: {
    title: string;
    description: string;
    count: number;
    children: ReactNode;
  }) => (
    <section data-testid={`panel-${title}`}>
      <h2>{title}</h2>
      <p>{description}</p>
      <span data-testid={`count-${title}`}>{count}</span>
      {children}
    </section>
  ),
  OperazioniDetailHero: ({
    eyebrow,
    title,
    description,
    status,
    statusTone,
    children,
  }: {
    eyebrow: string;
    title: string;
    description: string;
    status: string;
    statusTone: string;
    children: ReactNode;
  }) => (
    <header data-testid="hero">
      <span>{eyebrow}</span>
      <span data-testid="hero-title">{title}</span>
      <span data-testid="hero-description">{description}</span>
      <span data-testid="hero-status">{status}</span>
      <span data-testid="hero-tone">{statusTone}</span>
      {children}
    </header>
  ),
  OperazioniHeroNotice: ({ title, description }: { title: string; description: string }) => (
    <div data-testid="hero-notice">
      {title}: {description}
    </div>
  ),
  OperazioniInfoGrid: ({ items }: { items: Array<{ label: string; value: string }> }) => (
    <dl data-testid="info-grid">
      {items.map((item) => (
        <div key={item.label} data-testid={`info-${item.label}`}>
          {item.value}
        </div>
      ))}
    </dl>
  ),
}));

type Vehicle = Record<string, unknown>;

function vehicle(overrides: Vehicle = {}): Vehicle {
  return {
    id: "veh-1",
    code: "MZ-01",
    name: "Pickup Ford",
    vehicle_type: "pickup",
    plate_number: "AB123CD",
    asset_tag: "  ",
    brand: "Ford",
    model: null,
    fuel_type: "diesel",
    current_status: "available",
    has_gps_device: true,
    gps_provider_code: "GPS-9",
    autodoc_url: "https://www.auto-doc.it/ricambi/ford",
    autodoc_title: "Ford Ranger 2.0",
    autodoc_data: { Motore: "2.0 TDCi", Potenza: "170 CV" },
    autodoc_synced_at: "2026-10-01T08:30:00Z",
    autodoc_sync_error: "Ultimo sync parziale",
    is_active: true,
    current_assignment: { assignment_target_type: "team", start_at: "2026-09-01T07:00:00Z" },
    last_odometer_km: 12345,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-10-02T10:00:00Z",
    ...overrides,
  };
}

function fuelLog(overrides: Record<string, unknown> = {}) {
  return {
    id: "log-1",
    vehicle_id: "veh-1",
    usage_session_id: null,
    recorded_by_user_id: 1,
    fueled_at: "2026-10-01T09:00:00Z",
    liters: "40.5",
    total_cost: "80.10",
    odometer_km: "12000",
    station_name: "Q8 Oristano",
    notes: null,
    created_at: "2026-10-01T09:00:00Z",
    ...overrides,
  };
}

function emptyFuelLogs() {
  return { items: [], total: 0, page: 1, page_size: 25, total_pages: 1 };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function renderLoaded(data: Vehicle = vehicle()) {
  mocks.getVehicle.mockResolvedValue(data);
  render(<MezzoDetailPage />);
  return screen.findByTestId("panel-AUTODOC");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getVehicleFuelLogs.mockResolvedValue(emptyFuelLogs());
});

describe("MezzoDetailPage shell and loading", () => {
  test("shows the loading copy, then the module page chrome and the vehicle", async () => {
    const pending = deferred<Vehicle>();
    mocks.getVehicle.mockReturnValue(pending.promise);
    render(<MezzoDetailPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Dettaglio mezzo" })).toBeInTheDocument();
    expect(screen.getByText("Scheda e storico del veicolo.")).toBeInTheDocument();
    expect(screen.getByText("ID veh-1")).toBeInTheDocument();
    expect(screen.getByText("Caricamento mezzo in corso...")).toBeInTheDocument();
    expect(mocks.getVehicle).toHaveBeenCalledWith("veh-1");

    pending.resolve(vehicle());
    expect(await screen.findByTestId("hero-title")).toHaveTextContent("Pickup Ford");
  });

  test("renders the Error message when loading fails", async () => {
    mocks.getVehicle.mockRejectedValue(new Error("Mezzo bloccato"));
    render(<MezzoDetailPage />);
    expect(await screen.findByText("Mezzo bloccato")).toHaveClass("text-red-700");
  });

  test("renders the fallback message for non-Error failures", async () => {
    mocks.getVehicle.mockRejectedValue("boom");
    render(<MezzoDetailPage />);
    expect(await screen.findByText("Errore caricamento mezzo")).toBeInTheDocument();
  });

  test("renders 'Mezzo non trovato' when the API returns no vehicle", async () => {
    mocks.getVehicle.mockResolvedValue(null);
    render(<MezzoDetailPage />);
    expect(await screen.findByText("Mezzo non trovato")).toBeInTheDocument();
  });
});

describe("MezzoDetailContent detail", () => {
  test("renders hero, breadcrumb, info grid and placeholder panels for a fully populated vehicle", async () => {
    await renderLoaded();

    expect(screen.getByRole("link", { name: /Torna ai mezzi/ })).toHaveAttribute("href", "/operazioni/mezzi");
    expect(screen.getByTestId("breadcrumb")).toHaveTextContent(
      "Operazioni|/operazioni > Mezzi|/operazioni/mezzi > Pickup Ford|",
    );
    expect(screen.getByText("Fleet detail")).toBeInTheDocument();
    expect(screen.getByTestId("hero-description")).toHaveTextContent("MZ-01 · AB123CD · GPS GPS-9");
    expect(screen.getByTestId("hero-status")).toHaveTextContent("Disponibile");
    expect(screen.getByTestId("hero-tone")).toHaveTextContent("bg-emerald-50 text-emerald-700");
    expect(screen.getByTestId("hero-notice")).toHaveTextContent("Dotazione: Il mezzo risulta dotato di dispositivo GPS.");

    expect(screen.getByTestId("count-Scheda mezzo")).toHaveTextContent("11");
    expect(screen.getByTestId("info-Codice")).toHaveTextContent("MZ-01");
    expect(screen.getByTestId("info-Targa")).toHaveTextContent("AB123CD");
    expect(screen.getByTestId("info-Asset tag")).toHaveTextContent("—");
    expect(screen.getByTestId("info-Tipo")).toHaveTextContent("pickup");
    expect(screen.getByTestId("info-Marca / Modello")).toHaveTextContent("Ford");
    expect(screen.getByTestId("info-Carburante")).toHaveTextContent("diesel");
    expect(screen.getByTestId("info-Stato")).toHaveTextContent("Disponibile");
    expect(screen.getByTestId("info-Attivo")).toHaveTextContent("Si");
    expect(screen.getByTestId("info-GPS")).toHaveTextContent("Si");
    expect(screen.getByTestId("info-Codice GPS")).toHaveTextContent("GPS-9");
    expect(screen.getByTestId("info-Ultimo contachilometri")).toHaveTextContent("12.345 km");
    expect(screen.getByTestId("info-Assegnazione corrente")).toHaveTextContent(/^Team · dal \d{2}\/\d{2}\/2026/);
    expect(screen.getByTestId("info-Creato il")).toHaveTextContent(/2026/);
    expect(screen.getByTestId("info-Ultimo aggiornamento")).toHaveTextContent(/2026/);

    expect(screen.getByText("Storico assegnazioni in implementazione.")).toBeInTheDocument();
    expect(screen.getByText("Lista utilizzi in implementazione.")).toBeInTheDocument();
    expect(screen.getByText("Storico manutenzioni in implementazione.")).toBeInTheDocument();
    expect(screen.getByTestId("count-Assegnazioni")).toHaveTextContent("0");
  });

  test("falls back for missing optional data and unknown status", async () => {
    await renderLoaded(
      vehicle({
        plate_number: null,
        gps_provider_code: null,
        has_gps_device: false,
        brand: null,
        model: null,
        current_status: "retired",
        is_active: false,
        last_odometer_km: null,
        current_assignment: { assignment_target_type: "operator", start_at: null },
      }),
    );

    expect(screen.getByTestId("hero-description")).toHaveTextContent(/^MZ-01$/);
    expect(screen.getByTestId("hero-status")).toHaveTextContent("retired");
    expect(screen.getByTestId("hero-tone")).toHaveTextContent("bg-gray-100 text-gray-600");
    expect(screen.getByTestId("hero-notice")).toHaveTextContent("Il mezzo non risulta dotato di dispositivo GPS.");
    expect(screen.getByTestId("info-Targa")).toHaveTextContent("—");
    expect(screen.getByTestId("info-Marca / Modello")).toHaveTextContent("—");
    expect(screen.getByTestId("info-Stato")).toHaveTextContent("retired");
    expect(screen.getByTestId("info-Attivo")).toHaveTextContent("No");
    expect(screen.getByTestId("info-GPS")).toHaveTextContent("No");
    expect(screen.getByTestId("info-Codice GPS")).toHaveTextContent("—");
    expect(screen.getByTestId("info-Ultimo contachilometri")).toHaveTextContent("—");
    expect(screen.getByTestId("info-Assegnazione corrente")).toHaveTextContent("Operatore · dal —");
  });

  test("shows 'Nessuna' when there is no current assignment", async () => {
    await renderLoaded(vehicle({ current_assignment: null }));
    expect(screen.getByTestId("info-Assegnazione corrente")).toHaveTextContent("Nessuna");
  });

  test.each([
    ["available", "Disponibile", "bg-emerald-50 text-emerald-700"],
    ["assigned", "Assegnato", "bg-sky-50 text-sky-700"],
    ["in_use", "In utilizzo", "bg-amber-50 text-amber-700"],
    ["maintenance", "In manutenzione", "bg-rose-50 text-rose-700"],
    ["out_of_service", "Fuori servizio", "bg-gray-100 text-gray-600"],
    ["", "", "bg-gray-100 text-gray-600"],
  ])("shows the same status label in hero and info grid for status %j", async (status, label, tone) => {
    await renderLoaded(vehicle({ current_status: status }));
    expect(screen.getByTestId("hero-status").textContent).toBe(label);
    expect(screen.getByTestId("info-Stato").textContent).toBe(label);
    expect(screen.getByTestId("hero-tone").textContent).toBe(tone);
  });

  test("refreshes hero and info grid with the vehicle returned by the AUTODOC save", async () => {
    mocks.updateVehicle.mockResolvedValue(
      vehicle({ plate_number: "ZZ999ZZ", current_status: "maintenance", is_active: false, current_assignment: null }),
    );
    const panel = within(await renderLoaded());
    fireEvent.click(panel.getByRole("button", { name: "Salva link" }));

    expect(await panel.findByText("Link AUTODOC salvato.")).toBeInTheDocument();
    expect(screen.getByTestId("hero-status")).toHaveTextContent("In manutenzione");
    expect(screen.getByTestId("info-Stato")).toHaveTextContent("In manutenzione");
    expect(screen.getByTestId("info-Targa")).toHaveTextContent("ZZ999ZZ");
    expect(screen.getByTestId("info-Attivo")).toHaveTextContent("No");
    expect(screen.getByTestId("info-Assegnazione corrente")).toHaveTextContent("Nessuna");
  });
});

describe("AutodocPanel", () => {
  test("renders the saved AUTODOC state with link, sync info and data entries", async () => {
    const panel = within(await renderLoaded());

    expect(panel.getByRole("heading", { name: "AUTODOC" })).toBeInTheDocument();
    expect(
      panel.getByText(
        "Collegamento rapido alla scheda tecnica del mezzo su AUTODOC e sync asincrona tramite worker browser dedicato.",
      ),
    ).toBeInTheDocument();
    expect(panel.getByTestId("count-AUTODOC")).toHaveTextContent("2");

    const input = panel.getByPlaceholderText("https://www.auto-doc.it/ricambi-auto/...");
    expect(input).toHaveValue("https://www.auto-doc.it/ricambi/ford");
    expect(panel.getByRole("button", { name: "Salva link" })).toBeEnabled();

    const open = panel.getByRole("link", { name: "Apri AUTODOC" });
    expect(open).toHaveAttribute("href", "https://www.auto-doc.it/ricambi/ford");
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noreferrer");
    expect(panel.getByRole("button", { name: "Sincronizza dettagli automezzo" })).toBeEnabled();

    expect(panel.getByText("Nota tecnica")).toBeInTheDocument();
    expect(panel.getByText("Just a moment…")).toHaveClass("font-medium");
    expect(panel.getByText(/^Ultimo tentativo sync: /)).toBeInTheDocument();
    expect(panel.getByText("Ultimo sync parziale")).toHaveClass("text-amber-700");

    expect(panel.getByText("Dati AUTODOC salvati")).toBeInTheDocument();
    expect(panel.getByText("Ford Ranger 2.0")).toBeInTheDocument();
    const terms = panel.getAllByRole("term").map((node) => node.textContent);
    const definitions = panel.getAllByRole("definition").map((node) => node.textContent);
    expect(terms).toEqual(["Motore", "Potenza"]);
    expect(definitions).toEqual(["2.0 TDCi", "170 CV"]);
  });

  test("renders the empty AUTODOC state with disabled actions and no saved data block", async () => {
    const panel = within(
      await renderLoaded(
        vehicle({
          autodoc_url: null,
          autodoc_title: null,
          autodoc_data: null,
          autodoc_synced_at: null,
          autodoc_sync_error: null,
        }),
      ),
    );

    expect(panel.getByTestId("count-AUTODOC")).toHaveTextContent("0");
    expect(panel.getByPlaceholderText("https://www.auto-doc.it/ricambi-auto/...")).toHaveValue("");
    expect(panel.queryByRole("link", { name: "Apri AUTODOC" })).not.toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Apri AUTODOC" })).toBeDisabled();
    expect(panel.getByRole("button", { name: "Sincronizza dettagli automezzo" })).toBeDisabled();
    expect(panel.queryByText(/Ultimo tentativo sync/)).not.toBeInTheDocument();
    expect(panel.queryByText("Dati AUTODOC salvati")).not.toBeInTheDocument();
  });

  test("shows the saved data block with title only when data is an empty object", async () => {
    const panel = within(await renderLoaded(vehicle({ autodoc_data: {}, autodoc_title: "Solo titolo" })));
    expect(panel.getByTestId("count-AUTODOC")).toHaveTextContent("0");
    expect(panel.getByText("Dati AUTODOC salvati")).toBeInTheDocument();
    expect(panel.getByText("Solo titolo")).toBeInTheDocument();
    expect(panel.queryByRole("term")).not.toBeInTheDocument();
    expect(panel.getByText("Dati AUTODOC salvati").parentElement?.querySelector("dl")).toBeNull();
  });

  test("shows the saved data block without title when only data is present", async () => {
    const panel = within(await renderLoaded(vehicle({ autodoc_title: null, autodoc_data: { Anno: "2020" } })));
    expect(panel.getByTestId("count-AUTODOC")).toHaveTextContent("1");
    const block = panel.getByText("Dati AUTODOC salvati").parentElement as HTMLElement;
    expect(block.querySelectorAll("p")).toHaveLength(1);
    expect(within(block).getByRole("term")).toHaveTextContent("Anno");
  });

  test("rejects an empty or whitespace-only link without calling the API", async () => {
    const panel = within(await renderLoaded(vehicle({ autodoc_url: null })));
    const input = panel.getByPlaceholderText("https://www.auto-doc.it/ricambi-auto/...");

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(panel.getByRole("button", { name: "Salva link" }));

    expect(await panel.findByText("Inserisci un link AUTODOC valido.")).toHaveClass("text-red-700");
    expect(mocks.updateVehicle).not.toHaveBeenCalled();
  });

  test("rejects non auto-doc.it hosts and unparsable URLs, clearing a previous message", async () => {
    const updated = vehicle({ autodoc_url: "https://auto-doc.it/nuovo" });
    mocks.updateVehicle.mockResolvedValue(updated);
    const panel = within(await renderLoaded());
    const input = panel.getByPlaceholderText("https://www.auto-doc.it/ricambi-auto/...");
    const save = panel.getByRole("button", { name: "Salva link" });

    fireEvent.change(input, { target: { value: "https://auto-doc.it/nuovo" } });
    fireEvent.click(save);
    expect(await panel.findByText("Link AUTODOC salvato.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "https://example.com/auto-doc.it" } });
    fireEvent.click(save);
    expect(await panel.findByText("Il link deve puntare a auto-doc.it.")).toBeInTheDocument();
    expect(panel.queryByText("Link AUTODOC salvato.")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "non un url" } });
    fireEvent.click(save);
    expect(await panel.findByText("Il link deve puntare a auto-doc.it.")).toBeInTheDocument();
    expect(mocks.updateVehicle).toHaveBeenCalledTimes(1);
  });

  test("saves a trimmed link, shows the saving state and propagates the updated vehicle", async () => {
    const pending = deferred<Vehicle>();
    mocks.updateVehicle.mockReturnValue(pending.promise);
    const panel = within(await renderLoaded(vehicle({ autodoc_url: null })));
    const input = panel.getByPlaceholderText("https://www.auto-doc.it/ricambi-auto/...");

    fireEvent.change(input, { target: { value: "  https://WWW.Auto-Doc.it/ricambi/x  " } });
    fireEvent.click(panel.getByRole("button", { name: "Salva link" }));

    const savingButton = await panel.findByRole("button", { name: "Salvataggio..." });
    expect(savingButton).toBeDisabled();
    expect(mocks.updateVehicle).toHaveBeenCalledWith("veh-1", { autodoc_url: "https://WWW.Auto-Doc.it/ricambi/x" });

    pending.resolve(vehicle({ autodoc_url: "https://www.auto-doc.it/ricambi/x", name: "Pickup aggiornato" }));

    expect(await panel.findByText("Link AUTODOC salvato.")).toHaveClass("text-[#1D4E35]");
    expect(panel.getByRole("button", { name: "Salva link" })).toBeEnabled();
    expect(panel.getByRole("link", { name: "Apri AUTODOC" })).toHaveAttribute("href", "https://www.auto-doc.it/ricambi/x");
    expect(input).toHaveValue("https://www.auto-doc.it/ricambi/x");
    expect(screen.getByTestId("hero-title")).toHaveTextContent("Pickup aggiornato");
  });

  test("shows the Error message or the fallback when saving fails", async () => {
    mocks.updateVehicle.mockRejectedValueOnce(new Error("PATCH negato")).mockRejectedValueOnce({ detail: "x" });
    const panel = within(await renderLoaded());
    const save = panel.getByRole("button", { name: "Salva link" });

    fireEvent.click(save);
    expect(await panel.findByText("PATCH negato")).toHaveClass("text-red-700");
    expect(panel.getByRole("button", { name: "Salva link" })).toBeEnabled();

    fireEvent.click(save);
    expect(await panel.findByText("Errore salvataggio link AUTODOC")).toBeInTheDocument();
    expect(panel.queryByText("PATCH negato")).not.toBeInTheDocument();
  });

  test("queues the sync, shows the pending state and the job summary", async () => {
    const pending = deferred<{ job: { job_id: string; status: string } }>();
    mocks.queueSingleVehicleAutodocSync.mockReturnValue(pending.promise);
    const panel = within(await renderLoaded());

    fireEvent.click(panel.getByRole("button", { name: "Sincronizza dettagli automezzo" }));
    expect(await panel.findByRole("button", { name: "Accodamento..." })).toBeDisabled();
    expect(mocks.queueSingleVehicleAutodocSync).toHaveBeenCalledWith("veh-1");

    pending.resolve({ job: { job_id: "abcdef1234567890", status: "queued" } });
    expect(await panel.findByText("Sync AUTODOC accodata. Job abcdef12 in stato queued.")).toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Sincronizza dettagli automezzo" })).toBeEnabled();
  });

  test("shows the Error message or the fallback when queueing the sync fails", async () => {
    mocks.queueSingleVehicleAutodocSync
      .mockRejectedValueOnce(new Error("Worker offline"))
      .mockRejectedValueOnce("nope");
    const panel = within(await renderLoaded());
    const sync = panel.getByRole("button", { name: "Sincronizza dettagli automezzo" });

    fireEvent.click(sync);
    expect(await panel.findByText("Worker offline")).toHaveClass("text-red-700");

    fireEvent.click(sync);
    expect(await panel.findByText("Errore accodamento sync AUTODOC")).toBeInTheDocument();
  });

  test("replaces a previous success message with the empty-link error and keeps the input value", async () => {
    mocks.updateVehicle.mockResolvedValue(vehicle());
    const panel = within(await renderLoaded());
    const input = panel.getByPlaceholderText("https://www.auto-doc.it/ricambi-auto/...");
    const save = panel.getByRole("button", { name: "Salva link" });

    fireEvent.click(save);
    expect(await panel.findByText("Link AUTODOC salvato.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: " " } });
    fireEvent.click(save);
    expect(await panel.findByText("Inserisci un link AUTODOC valido.")).toHaveClass("text-red-700");
    expect(panel.queryByText("Link AUTODOC salvato.")).not.toBeInTheDocument();
    expect(panel.queryByText("Il link deve puntare a auto-doc.it.")).not.toBeInTheDocument();
    expect(input).toHaveValue(" ");
    expect(mocks.updateVehicle).toHaveBeenCalledTimes(1);
  });

  test("keeps the sync disabled without a saved link: a click neither queues nor shows feedback", async () => {
    const panel = within(await renderLoaded(vehicle({ autodoc_url: null })));
    const sync = panel.getByRole("button", { name: "Sincronizza dettagli automezzo" });
    expect(sync).toBeDisabled();

    fireEvent.click(sync);

    await waitFor(() => expect(sync).toBeDisabled());
    expect(mocks.queueSingleVehicleAutodocSync).not.toHaveBeenCalled();
    expect(panel.queryByText(/Sync AUTODOC accodata/)).not.toBeInTheDocument();
    expect(panel.queryByText("Salva prima il link AUTODOC del mezzo.")).not.toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Sincronizza dettagli automezzo" })).toBe(sync);
  });
});

describe("FuelLogsPanel", () => {
  test("shows loading and then the empty state", async () => {
    const pending = deferred<ReturnType<typeof emptyFuelLogs>>();
    mocks.getVehicleFuelLogs.mockReturnValue(pending.promise);
    const panel = within(await renderLoaded().then(() => screen.getByTestId("panel-Carburante")));

    expect(panel.getByText("Caricamento...")).toBeInTheDocument();
    expect(mocks.getVehicleFuelLogs).toHaveBeenCalledWith("veh-1", { page: "1", page_size: "25" });
    expect(panel.getByText("Storico rifornimenti e storni registrati.")).toBeInTheDocument();

    pending.resolve(emptyFuelLogs());
    expect(await panel.findByText("Nessun rifornimento registrato per questo mezzo.")).toBeInTheDocument();
    expect(panel.getByTestId("count-Carburante")).toHaveTextContent("0");
  });

  test("ignores fuel log loading errors and shows the empty state", async () => {
    mocks.getVehicleFuelLogs.mockRejectedValue(new Error("down"));
    await renderLoaded();
    const panel = within(screen.getByTestId("panel-Carburante"));
    expect(await panel.findByText("Nessun rifornimento registrato per questo mezzo.")).toBeInTheDocument();
  });

  test("renders summary, rows, storno markers and single-page layout", async () => {
    mocks.getVehicleFuelLogs.mockResolvedValue({
      items: [
        fuelLog(),
        fuelLog({ id: "log-2", liters: "-10", total_cost: "-20", odometer_km: null, station_name: null }),
        fuelLog({ id: "log-3", liters: null, total_cost: null, odometer_km: "0" }),
      ],
      total: 3,
      page: 1,
      page_size: 25,
      total_pages: 1,
    });
    await renderLoaded();
    const panel = within(screen.getByTestId("panel-Carburante"));

    expect(await panel.findByText("Litri netti")).toBeInTheDocument();
    expect(panel.getByTestId("count-Carburante")).toHaveTextContent("3");
    expect(panel.getByText("30,50 L")).toBeInTheDocument();
    expect(panel.getByText("€ 60,10")).toBeInTheDocument();
    const rifornimenti = panel.getByText("Rifornimenti").nextElementSibling as HTMLElement;
    expect(rifornimenti).toHaveTextContent("2");
    const storni = panel.getAllByText("Storni")[0].nextElementSibling as HTMLElement;
    expect(storni).toHaveTextContent("1");
    expect(storni).toHaveClass("text-amber-700");

    expect(panel.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Data",
      "Litri",
      "Costo",
      "Km",
      "Stazione",
      "",
    ]);
    const rows = panel.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);

    const first = within(rows[0]).getAllByRole("cell").map((c) => c.textContent);
    expect(first.slice(1)).toEqual(["40,50 L", "€ 80,10", "12.000 km", "Q8 Oristano", ""]);
    expect(rows[0]).not.toHaveClass("bg-amber-50");
    expect(rows[0]).toHaveClass("bg-white");
    const firstCells = within(rows[0]).getAllByRole("cell");
    expect(firstCells[1]).toHaveClass("text-gray-900");
    expect(firstCells[2]).toHaveClass("text-gray-700");

    const second = within(rows[1]).getAllByRole("cell");
    expect(second.slice(1).map((c) => c.textContent)).toEqual(["-10,00 L", "€ -20,00", "—", "—", "Storno"]);
    expect(rows[1]).toHaveClass("bg-amber-50");
    expect(second[1]).toHaveClass("text-amber-700");
    expect(second[2]).toHaveClass("text-amber-700");
    expect(rows[1]).not.toHaveClass("bg-white");
    expect(panel.getByText("Rifornimenti")).toHaveClass("text-gray-500");
    expect(rifornimenti).toHaveClass("text-gray-900");

    const third = within(rows[2]).getAllByRole("cell").map((c) => c.textContent);
    expect(third.slice(1)).toEqual(["— L", "—", "0 km", "Q8 Oristano", ""]);

    expect(panel.queryByText(/^Pagina /)).not.toBeInTheDocument();
  });

  test("keeps the neutral storni tone without storni and paginates across pages", async () => {
    mocks.getVehicleFuelLogs.mockImplementation(async (_id: string, params: { page: string }) => ({
      items: [fuelLog({ id: `log-p${params.page}` })],
      total: 30,
      page: Number(params.page),
      page_size: 25,
      total_pages: 2,
    }));
    await renderLoaded();
    const panel = within(screen.getByTestId("panel-Carburante"));

    expect(await panel.findByText("Pagina 1 di 2 · 30 righe totali")).toBeInTheDocument();
    const storni = panel.getByText("Storni").nextElementSibling as HTMLElement;
    expect(storni).toHaveTextContent("0");
    expect(storni).toHaveClass("text-gray-900");

    const prev = panel.getByRole("button", { name: "← Prec" });
    const next = panel.getByRole("button", { name: "Succ →" });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();

    fireEvent.click(next);
    expect(await panel.findByText("Pagina 2 di 2 · 30 righe totali")).toBeInTheDocument();
    expect(mocks.getVehicleFuelLogs).toHaveBeenLastCalledWith("veh-1", { page: "2", page_size: "25" });
    expect(panel.getByRole("button", { name: "Succ →" })).toBeDisabled();

    fireEvent.click(panel.getByRole("button", { name: "← Prec" }));
    expect(await panel.findByText("Pagina 1 di 2 · 30 righe totali")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getVehicleFuelLogs).toHaveBeenLastCalledWith("veh-1", { page: "1", page_size: "25" }));
  });
});

describe("AutodocPanel API call order", () => {
  test("loads the vehicle before fuel logs and never calls mutations on render", async () => {
    await renderLoaded();
    await waitFor(() => expect(mocks.getVehicleFuelLogs).toHaveBeenCalled());
    expect(mocks.getVehicle.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.getVehicleFuelLogs.mock.invocationCallOrder[0],
    );
    expect(mocks.updateVehicle).not.toHaveBeenCalled();
    expect(mocks.queueSingleVehicleAutodocSync).not.toHaveBeenCalled();
  });
});
