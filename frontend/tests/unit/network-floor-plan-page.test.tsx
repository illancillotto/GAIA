import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import NetworkFloorPlanPage from "@/app/network/floor-plan/page";
import type { DevicePosition, NetworkDevice, NetworkFloorPlan, NetworkFloorPlanDetail } from "@/types/api";

// Caratterizzazione della pagina Planimetria del modulo rete (R334): caricamento piani e
// dispositivi, dettaglio del piano selezionato, salvataggio posizioni (drag e aggiunta),
// creazione planimetria e messaggi di errore. La pagina non legge dati di tracking.

const mocks = vi.hoisted(() => ({
  listPlans: vi.fn(),
  listDevices: vi.fn(),
  getPlan: vi.fn(),
  createPlan: vi.fn(),
  updatePosition: vi.fn(),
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

vi.mock("react-draggable", () => ({
  default: ({
    children,
    defaultPosition,
    onStop,
  }: {
    children: ReactNode;
    defaultPosition: { x: number; y: number };
    onStop: (event: unknown, data: { x: number; y: number }) => void;
  }) => (
    <div data-testid="draggable" data-x={defaultPosition.x} data-y={defaultPosition.y}>
      {children}
      <button type="button" onClick={() => onStop(null, { x: 111, y: 222 })}>
        Rilascia
      </button>
    </div>
  ),
}));

vi.mock("@/lib/api", () => ({
  getNetworkFloorPlans: (...args: unknown[]) => mocks.listPlans(...args),
  getNetworkDevices: (...args: unknown[]) => mocks.listDevices(...args),
  getNetworkFloorPlan: (...args: unknown[]) => mocks.getPlan(...args),
  createNetworkFloorPlan: (...args: unknown[]) => mocks.createPlan(...args),
  updateNetworkDevicePosition: (...args: unknown[]) => mocks.updatePosition(...args),
}));

function device(overrides: Partial<NetworkDevice>): NetworkDevice {
  return {
    id: 0,
    ip_address: "10.0.0.0",
    hostname: null,
    display_name: null,
    resolved_label: "",
    status: "online",
    assigned_user: null,
    ...overrides,
  } as NetworkDevice;
}

function plan(overrides: Partial<NetworkFloorPlan>): NetworkFloorPlan {
  return {
    id: 0,
    name: "Piano",
    building: null,
    floor_label: "0",
    svg_content: null,
    image_url: null,
    width: null,
    height: null,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
    ...overrides,
  };
}

function position(id: number, deviceId: number, label: string | null): DevicePosition {
  return {
    id,
    device_id: deviceId,
    floor_plan_id: 1,
    x: id * 10,
    y: id * 20,
    label,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
  };
}

const DEVICES = [
  device({ id: 1, ip_address: "10.0.0.1", resolved_label: "Switch core", status: "online" }),
  device({ id: 2, ip_address: "10.0.0.2", display_name: "Stampante", hostname: "prn-01", status: "offline" }),
  device({ id: 3, ip_address: "10.0.0.3", hostname: "nas-01", status: "online" }),
  device({ id: 4, ip_address: "10.0.0.4", status: "offline" }),
];

const PLAN_ONE = plan({ id: 1, name: "Sede piano terra", building: "Sede", floor_label: "1", image_url: "/plan-1.png" });
const PLAN_TWO = plan({ id: 2, name: "Magazzino", floor_label: "2", svg_content: "<svg><text>Mappa SVG</text></svg>" });

const DETAIL_ONE: NetworkFloorPlanDetail = {
  ...PLAN_ONE,
  positions: [position(11, 1, "Rack A"), position(12, 2, null), position(13, 3, "Ufficio"), position(14, 4, null), position(15, 99, "Orfano")],
};
const DETAIL_TWO: NetworkFloorPlanDetail = { ...PLAN_TWO, positions: [] };

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function detailFor(_token: string, planId: number) {
  return Promise.resolve(planId === 1 ? DETAIL_ONE : DETAIL_TWO);
}

async function renderLoadedPlanOne() {
  render(<NetworkFloorPlanPage />);
  await screen.findByText("Sede · Piano 1");
  await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(1));
}

function fillCreateForm(values: { name?: string; floor?: string; building?: string; image?: string; svg?: string }) {
  const fields: [string, string | undefined][] = [
    ["Nome planimetria", values.name],
    ["Piano / etichetta", values.floor],
    ["Edificio", values.building],
    ["URL immagine PNG/JPG", values.image],
    ["Incolla SVG inline se disponibile", values.svg],
  ];
  for (const [placeholder, value] of fields) {
    if (value !== undefined) {
      fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
    }
  }
}

describe("NetworkFloorPlanPage", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    mocks.listPlans.mockResolvedValue([PLAN_ONE, PLAN_TWO]);
    mocks.listDevices.mockResolvedValue({ items: DEVICES, total: DEVICES.length, page: 1, page_size: 200 });
    mocks.getPlan.mockImplementation(detailFor);
    mocks.updatePosition.mockResolvedValue({});
  });

  test("renders the selected plan with positioned devices and the plan list", async () => {
    await renderLoadedPlanOne();

    expect(screen.getByRole("heading", { name: "Planimetria" })).toBeInTheDocument();
    expect(screen.getByText("Mappa")).toBeInTheDocument();
    expect(mocks.listPlans).toHaveBeenCalledWith("token");
    expect(mocks.listDevices).toHaveBeenCalledWith("token", { pageSize: 200 });
    expect(mocks.getPlan).toHaveBeenCalledWith("token", 1);

    const planOneButton = screen.getByRole("button", { name: /Sede piano terra/ });
    const planTwoButton = screen.getByRole("button", { name: /Magazzino/ });
    expect(planOneButton).toHaveClass("border-[#1D4E35]");
    expect(planTwoButton).toHaveClass("border-gray-200");
    expect(within(planOneButton).getByText("Sede")).toBeInTheDocument();
    expect(within(planTwoButton).getByText("Edificio non indicato")).toBeInTheDocument();

    expect(screen.getByLabelText("Sede piano terra")).toHaveStyle({ backgroundImage: "url(/plan-1.png)" });
    expect(screen.queryByText("Mappa SVG")).not.toBeInTheDocument();

    const draggables = screen.getAllByTestId("draggable");
    expect(draggables).toHaveLength(4);
    expect(draggables[0]).toHaveAttribute("data-x", "110");
    expect(draggables[0]).toHaveAttribute("data-y", "220");
    expect(within(draggables[0]).getByText("Switch core", { selector: ".sr-only" })).toBeInTheDocument();
    expect(within(draggables[1]).getByText("prn-01", { selector: ".sr-only" })).toBeInTheDocument();
    expect(within(draggables[3]).getByText("10.0.0.4", { selector: ".sr-only" })).toBeInTheDocument();
    expect(draggables[0].querySelector(".bg-green-600")).not.toBeNull();
    expect(draggables[1].querySelector(".bg-red-600")).not.toBeNull();

    expect(screen.getAllByText("Switch core", { selector: "p" })).toHaveLength(2);
    expect(screen.getAllByText("Stampante")).toHaveLength(2);
    expect(screen.getAllByText("nas-01", { selector: "p.font-medium" })).toHaveLength(2);
    expect(screen.getAllByText("10.0.0.4", { selector: "p.font-medium" })).toHaveLength(2);
    expect(screen.getAllByText("10.0.0.2 · Stampante")).toHaveLength(2);
    expect(screen.getAllByText("Rack A")).toHaveLength(2);
    expect(screen.getAllByText("Posizione non etichettata")).toHaveLength(4);
    expect(screen.queryByText("Orfano")).not.toBeInTheDocument();
    expect(screen.getAllByText("online")).toHaveLength(2);
    expect(screen.getAllByText("offline")).toHaveLength(2);
    expect(screen.getByText("Tutti i dispositivi caricati risultano già posizionati su questa planimetria.")).toBeInTheDocument();
    expect(screen.queryByText("Planimetria non disponibile")).not.toBeInTheDocument();
  });

  test("saves a dragged position, shows the saving state and reloads the plan", async () => {
    await renderLoadedPlanOne();
    const pending = deferred<object>();
    mocks.updatePosition.mockReturnValueOnce(pending.promise);

    fireEvent.click(within(screen.getAllByTestId("draggable")[0]).getByRole("button", { name: "Rilascia" }));

    expect(mocks.updatePosition).toHaveBeenCalledWith("token", 1, { floor_plan_id: 1, x: 111, y: 222, label: "Rack A" });
    expect(within(screen.getAllByTestId("draggable")[0]).getByText("Salvataggio…")).toBeInTheDocument();
    expect(within(screen.getAllByTestId("draggable")[1]).queryByText("Salvataggio…")).not.toBeInTheDocument();

    pending.resolve({});
    await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("Salvataggio…")).not.toBeInTheDocument());
    expect(mocks.getPlan).toHaveBeenLastCalledWith("token", 1);
  });

  test("switches plan, renders svg overlay and adds an unpositioned device at the default point", async () => {
    await renderLoadedPlanOne();

    fireEvent.click(screen.getByRole("button", { name: /Magazzino/ }));
    await screen.findByText("Edificio n/d · Piano 2");
    await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(2));
    expect(mocks.getPlan).toHaveBeenLastCalledWith("token", 2);

    expect(screen.getByText("Mappa SVG")).toBeInTheDocument();
    expect(screen.queryByLabelText("Magazzino")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("draggable")).toHaveLength(0);
    expect(screen.queryByText("Tutti i dispositivi caricati risultano già posizionati su questa planimetria.")).not.toBeInTheDocument();

    const addButtons = ["Switch core", "Stampante", "nas-01", "10.0.0.4"].map((label) =>
      screen.getByRole("button", { name: new RegExp(`^${label.replace(/\./g, "\\.")}`) }),
    );
    expect(within(addButtons[3]).getByText("10.0.0.4", { selector: "p.font-medium" })).toBeInTheDocument();

    fireEvent.click(addButtons[2]);
    await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(3));
    expect(mocks.updatePosition).toHaveBeenCalledWith("token", 3, { floor_plan_id: 2, x: 40, y: 40, label: null });
    expect(mocks.getPlan).toHaveBeenLastCalledWith("token", 2);
  });

  test("shows the empty state and keeps create disabled until the required fields are set", async () => {
    mocks.listPlans.mockResolvedValue([]);
    mocks.listDevices.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 200 });
    render(<NetworkFloorPlanPage />);

    await waitFor(() => expect(mocks.listDevices).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Nessuna planimetria disponibile")).toBeInTheDocument();
    expect(mocks.getPlan).not.toHaveBeenCalled();

    const save = screen.getByRole("button", { name: "Salva planimetria" });
    expect(save).toBeDisabled();
    fillCreateForm({ name: "Nuovo" });
    expect(save).toBeDisabled();
    fillCreateForm({ floor: "3" });
    expect(save).toBeDisabled();
    fillCreateForm({ svg: "<svg />" });
    expect(save).toBeEnabled();
    fillCreateForm({ svg: "", image: "/x.png" });
    expect(save).toBeEnabled();
  });

  test("creates a plan with nullable optional fields and selects it after reload", async () => {
    mocks.listPlans.mockResolvedValueOnce([]).mockResolvedValue([PLAN_TWO]);
    mocks.createPlan.mockResolvedValue({ ...PLAN_TWO });
    render(<NetworkFloorPlanPage />);
    await screen.findByText("Nessuna planimetria disponibile");
    await waitFor(() => expect(mocks.listDevices).toHaveBeenCalledTimes(1));

    fillCreateForm({ name: "Magazzino", floor: "2", image: "/m.png" });
    fireEvent.click(screen.getByRole("button", { name: "Salva planimetria" }));

    await screen.findByText("Edificio n/d · Piano 2");
    await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(1));
    expect(mocks.createPlan).toHaveBeenCalledWith("token", {
      name: "Magazzino",
      floor_label: "2",
      building: null,
      svg_content: null,
      image_url: "/m.png",
    });
    expect(mocks.listPlans).toHaveBeenCalledTimes(2);
    expect(mocks.getPlan).toHaveBeenCalledWith("token", 2);
    expect(screen.getByPlaceholderText("Nome planimetria")).toHaveValue("");
    expect(screen.getByPlaceholderText("Piano / etichetta")).toHaveValue("");
    expect(screen.getByPlaceholderText("URL immagine PNG/JPG")).toHaveValue("");
  });

  test("creates a plan with building and svg while another plan stays selected during reload", async () => {
    mocks.createPlan.mockResolvedValue({ ...PLAN_TWO });
    await renderLoadedPlanOne();

    fillCreateForm({ name: "Magazzino", floor: "2", building: "Deposito", svg: "<svg />" });
    fireEvent.click(screen.getByRole("button", { name: "Salva planimetria" }));

    await screen.findByText("Edificio n/d · Piano 2");
    await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(2));
    expect(mocks.createPlan).toHaveBeenCalledWith("token", {
      name: "Magazzino",
      floor_label: "2",
      building: "Deposito",
      svg_content: "<svg />",
      image_url: null,
    });
    expect(mocks.listPlans).toHaveBeenCalledTimes(2);
    expect(mocks.getPlan.mock.calls.map((call) => call[1])).toEqual([1, 2]);
    expect(screen.getByPlaceholderText("Edificio")).toHaveValue("");
    expect(screen.getByPlaceholderText("Incolla SVG inline se disponibile")).toHaveValue("");
  });

  test.each([
    [new Error("Backend non raggiungibile"), "Backend non raggiungibile"],
    ["offline", "Errore nel caricamento planimetrie"],
  ])("reports base loading errors (%s)", async (failure, message) => {
    mocks.listPlans.mockRejectedValue(failure);
    render(<NetworkFloorPlanPage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Planimetria non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuna planimetria disponibile")).toBeInTheDocument();
    expect(mocks.getPlan).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("Dettaglio assente"), "Dettaglio assente"],
    ["offline", "Errore nel caricamento planimetria"],
  ])("reports plan detail errors while plans are listed (%s)", async (failure, message) => {
    mocks.getPlan.mockRejectedValue(failure);
    render(<NetworkFloorPlanPage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.getPlan).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Nessuna planimetria disponibile")).toBeInTheDocument();
    expect(screen.queryByText("Piani disponibili")).not.toBeInTheDocument();
  });

  test.each([
    [new Error("Posizione rifiutata"), "Posizione rifiutata"],
    ["offline", "Errore salvataggio posizione"],
  ])("reports position save errors and clears them after a successful save (%s)", async (failure, message) => {
    await renderLoadedPlanOne();
    mocks.updatePosition.mockRejectedValueOnce(failure);

    fireEvent.click(within(screen.getAllByTestId("draggable")[1]).getByRole("button", { name: "Rilascia" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.updatePosition).toHaveBeenCalledWith("token", 2, { floor_plan_id: 1, x: 111, y: 222, label: null });
    expect(mocks.getPlan).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Salvataggio…")).not.toBeInTheDocument();

    fireEvent.click(within(screen.getAllByTestId("draggable")[1]).getByRole("button", { name: "Rilascia" }));
    await waitFor(() => expect(mocks.getPlan).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("Planimetria non disponibile")).not.toBeInTheDocument());
  });

  test.each([
    [new Error("Nome duplicato"), "Nome duplicato"],
    ["offline", "Errore creazione planimetria"],
  ])("reports plan creation errors without resetting the form (%s)", async (failure, message) => {
    await renderLoadedPlanOne();
    mocks.createPlan.mockRejectedValue(failure);

    fillCreateForm({ name: "Duplicato", floor: "1", image: "/d.png" });
    fireEvent.click(screen.getByRole("button", { name: "Salva planimetria" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.listPlans).toHaveBeenCalledTimes(1);
    expect(screen.getByPlaceholderText("Nome planimetria")).toHaveValue("Duplicato");
    expect(screen.getByText("Sede · Piano 1")).toBeInTheDocument();
  });
});
