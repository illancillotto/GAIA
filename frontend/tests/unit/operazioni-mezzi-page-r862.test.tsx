import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MezziPage from "@/app/operazioni/mezzi/page";

const mocks = vi.hoisted(() => ({
  getVehicles: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getVehicles: mocks.getVehicles,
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

vi.mock("@/components/operazioni/import-fleet-transactions-modal", () => ({
  ImportFleetTransactionsModal: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <div data-testid="import-modal">
        <button type="button" onClick={onClose}>
          Chiudi import
        </button>
      </div>
    ) : null,
}));

type Vehicle = {
  id: string;
  code: string;
  name: string;
  vehicle_type: string;
  plate_number: string | null;
  current_status: string;
  has_gps_device: boolean;
  is_active: boolean;
  notes?: string | null;
  brand?: string | null;
  model?: string | null;
};

function vehicle(overrides: Partial<Vehicle> & { id: string }): Vehicle {
  return {
    code: "MZ-01",
    name: "Fiat Panda",
    vehicle_type: "auto",
    plate_number: "AB123CD",
    current_status: "available",
    has_gps_device: true,
    is_active: true,
    ...overrides,
  };
}

const fleet: Vehicle[] = [
  vehicle({ id: "v1", brand: "Fiat", model: "Panda", notes: "Sede centrale" }),
  vehicle({
    id: "v2",
    code: "MZ-02",
    name: "Iveco",
    vehicle_type: "truck",
    plate_number: null,
    current_status: "in_use",
    has_gps_device: false,
  }),
  vehicle({ id: "v3", code: "MZ-03", name: "Ducato Lungo", vehicle_type: "van", current_status: "maintenance" }),
  vehicle({ id: "v4", code: "MZ-04", name: "", vehicle_type: "equipment", current_status: "assigned" }),
  vehicle({
    id: "v5",
    code: "",
    name: "",
    vehicle_type: "golf_cart",
    plate_number: null,
    current_status: "out_of_service",
  }),
  vehicle({ id: "v6", code: "MZ-06", name: "Muletto", vehicle_type: "", current_status: "retired_now" }),
];

function renderPage() {
  return render(<MezziPage />);
}

beforeEach(() => {
  mocks.getVehicles.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("MezziPage (R862 characterization)", () => {
  test("shows loading, then the fleet summary, metrics and both card layouts", async () => {
    let resolve!: (value: unknown) => void;
    mocks.getVehicles.mockReturnValueOnce(new Promise((res) => (resolve = res)));
    const { container } = renderPage();

    expect(screen.getByRole("heading", { name: "Mezzi" })).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Lista");
    expect(screen.getByText("Caricamento mezzi in corso.")).toBeInTheDocument();
    expect(mocks.getVehicles).toHaveBeenCalledWith({ page_size: "24" });

    await act(async () => {
      resolve({ items: fleet, total: 42 });
    });

    expect(screen.queryByText("Caricamento mezzi in corso.")).not.toBeInTheDocument();
    expect(
      screen.getByText("1 disponibili, 1 assegnati, 1 in uso, 1 in manutenzione."),
    ).toBeInTheDocument();
    expect(screen.getByText("Sintesi flotta")).toBeInTheDocument();
    expect(screen.getByText("Mezzi totali").parentElement).toHaveTextContent("42");
    expect(screen.getByText("Tutti gli stati", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Nessuna ricerca testuale applicata.")).toBeInTheDocument();

    const links = container.querySelectorAll('a[href^="/operazioni/mezzi/v"]');
    expect(links).toHaveLength(12);
    const [desktop1, mobile1] = [links[0], links[6]];
    expect(desktop1).toHaveAttribute("href", "/operazioni/mezzi/v1");
    expect(mobile1).toHaveAttribute("href", "/operazioni/mezzi/v1");

    const desktop = within(desktop1 as HTMLElement);
    expect(desktop.getByText("FP")).toBeInTheDocument();
    expect(desktop.getByText("Disponibile")).toHaveClass("bg-emerald-50", "text-emerald-700");
    expect(desktop.getByText("Fiat · Panda · Automezzo")).toBeInTheDocument();
    expect(desktop.getByText("MZ-01 · AB123CD")).toBeInTheDocument();
    expect(desktop.getByText("GPS")).toBeInTheDocument();
    expect(desktop1.querySelector("img")).toHaveAttribute("src", "/vehicles/auto.jpg");

    const mobile = within(mobile1 as HTMLElement);
    expect(mobile.getByText("Automezzo")).toBeInTheDocument();
    expect(mobile.getByText("GPS attivo · Sede centrale")).toBeInTheDocument();
    expect(mobile1.querySelector(".from-emerald-50")).not.toBeNull();
  });

  test.each([
    {
      index: 1,
      initials: "IV",
      status: "In uso",
      tone: "bg-amber-50",
      visual: "from-amber-50",
      desktopSub: "Autocarro",
      reference: "MZ-02",
      mobileType: "Autocarro",
      gps: "No GPS",
      mobileGps: "Senza GPS",
      image: "/vehicles/truck.jpg",
    },
    {
      index: 2,
      initials: "DL",
      status: "In manutenzione",
      tone: "bg-rose-50",
      visual: "from-rose-50",
      desktopSub: "Furgone",
      reference: "MZ-03 · AB123CD",
      mobileType: "Furgone",
      gps: "GPS",
      mobileGps: "GPS attivo",
      image: "/vehicles/van.jpg",
    },
    {
      index: 3,
      initials: "MZ",
      status: "Assegnato",
      tone: "bg-sky-50",
      visual: "from-sky-50",
      desktopSub: "Attrezzatura",
      reference: "MZ-04 · AB123CD",
      mobileType: "Attrezzatura",
      gps: "GPS",
      mobileGps: "GPS attivo",
      image: "/vehicles/equipment.jpg",
    },
    {
      index: 4,
      initials: "M",
      status: "Fuori servizio",
      tone: "bg-gray-100",
      visual: "from-gray-50",
      desktopSub: "golf cart",
      reference: "Senza riferimenti",
      mobileType: "golf cart",
      gps: "GPS",
      mobileGps: "GPS attivo",
      image: null,
    },
    {
      index: 5,
      initials: "MU",
      status: "retired now",
      tone: "bg-gray-100",
      visual: "from-emerald-50",
      desktopSub: "",
      reference: "MZ-06 · AB123CD",
      mobileType: "",
      gps: "GPS",
      mobileGps: "GPS attivo",
      image: null,
    },
  ])("renders vehicle $index with status $status", async (row) => {
    mocks.getVehicles.mockResolvedValueOnce({ items: fleet, total: fleet.length });
    const { container } = renderPage();
    await screen.findByText("Sintesi flotta");

    const links = container.querySelectorAll('a[href^="/operazioni/mezzi/v"]');
    const desktopCard = links[row.index] as HTMLElement;
    const mobileCard = links[row.index + 6] as HTMLElement;

    expect(desktopCard.querySelector(".h-10.w-10")).toHaveTextContent(row.initials);
    expect(within(desktopCard).getByText(row.status)).toHaveClass(row.tone);
    expect(desktopCard.querySelector("p.mt-0\\.5")?.textContent).toBe(row.desktopSub);
    expect(within(desktopCard).getByText(row.reference)).toBeInTheDocument();
    expect(within(desktopCard).getByText(row.gps)).toBeInTheDocument();
    if (row.image) {
      expect(desktopCard.querySelector("img")).toHaveAttribute("src", row.image);
    } else {
      expect(desktopCard.querySelector("img")).toBeNull();
    }

    expect(within(mobileCard).getByText(row.status)).toHaveClass(row.tone);
    expect(mobileCard.querySelector(`.${row.visual}`)).not.toBeNull();
    expect(mobileCard.querySelector("p.text-\\[11px\\]")?.textContent).toBe(row.mobileType);
    const expectedMobileRef = row.reference === "Senza riferimenti" ? row.mobileType : row.reference;
    expect(mobileCard.querySelector("p.mt-1")?.textContent).toBe(expectedMobileRef);
    expect(mobileCard.querySelector("p.truncate.text-xs")?.textContent).toBe(row.mobileGps);
  });

  test("passes trimmed search and status filter to the API and reflects them in the summary", async () => {
    mocks.getVehicles.mockResolvedValue({ items: fleet, total: fleet.length });
    renderPage();
    await screen.findByText("Sintesi flotta");

    const select = screen.getByRole("combobox");
    expect(Array.from((select as HTMLSelectElement).options).map((o) => [o.value, o.text])).toEqual([
      ["", "Tutti gli stati"],
      ["available", "Disponibile"],
      ["assigned", "Assegnato"],
      ["in_use", "In uso"],
      ["maintenance", "In manutenzione"],
      ["out_of_service", "Fuori servizio"],
    ]);

    fireEvent.change(screen.getByPlaceholderText("Cerca per nome, codice o targa"), {
      target: { value: "  panda  " },
    });
    await waitFor(() => expect(mocks.getVehicles).toHaveBeenLastCalledWith({ page_size: "24", search: "panda" }));
    expect(screen.getByText("Ricerca: panda")).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "maintenance" } });
    await waitFor(() =>
      expect(mocks.getVehicles).toHaveBeenLastCalledWith({
        page_size: "24",
        search: "panda",
        status: "maintenance",
      }),
    );
    expect(screen.getByText("In manutenzione", { selector: "p.mt-2" })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Cerca per nome, codice o targa"), {
      target: { value: "   " },
    });
    await waitFor(() =>
      expect(mocks.getVehicles).toHaveBeenLastCalledWith({ page_size: "24", status: "maintenance" }),
    );
    expect(screen.getByText("Nessuna ricerca testuale applicata.")).toBeInTheDocument();
  });

  test("falls back to empty list and zero total when the payload has no items", async () => {
    mocks.getVehicles.mockResolvedValueOnce({});
    renderPage();

    expect(await screen.findByText("Nessun mezzo trovato")).toBeInTheDocument();
    expect(screen.getByText("Non risultano veicoli con i filtri correnti.")).toBeInTheDocument();
    expect(screen.getByText("0 disponibili, 0 assegnati, 0 in uso, 0 in manutenzione.")).toBeInTheDocument();
    expect(screen.getByText("Mezzi totali").parentElement).toHaveTextContent("0");
  });

  test.each([
    { error: new Error("Backend non raggiungibile"), message: "Backend non raggiungibile" },
    { error: "boom", message: "Errore nel caricamento mezzi" },
  ])("shows the load error notice ($message)", async ({ error, message }) => {
    mocks.getVehicles.mockRejectedValueOnce(error);
    renderPage();

    expect(await screen.findByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Sintesi flotta")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun mezzo trovato")).toBeInTheDocument();
  });

  test("exposes navigation links and opens/closes the import modal", async () => {
    mocks.getVehicles.mockResolvedValueOnce({ items: [], total: 0 });
    renderPage();
    await screen.findByText("Nessun mezzo trovato");

    expect(screen.getByRole("link", { name: "Eventi White rifornimenti" })).toHaveAttribute(
      "href",
      "/operazioni/mezzi/rifornimenti-white",
    );
    expect(screen.getByRole("link", { name: "Transazioni non risolte" })).toHaveAttribute(
      "href",
      "/operazioni/mezzi/transazioni-non-risolte",
    );
    expect(screen.queryByTestId("import-modal")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Importa transazioni flotte" }));
    expect(screen.getByTestId("import-modal")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi import" }));
    expect(screen.queryByTestId("import-modal")).not.toBeInTheDocument();
  });
});
