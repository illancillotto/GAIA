import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GisQgisTools } from "@/app/gis/strumenti/qgis-tools";

const mocks = vi.hoisted(() => ({ createGisReadyQgisProject: vi.fn(), getGisOgcPoc: vi.fn() }));

vi.mock("@/lib/api/gis-qgis", () => ({
  createGisReadyQgisProject: (...args: unknown[]) => mocks.createGisReadyQgisProject(...args),
}));
vi.mock("@/lib/api/gis", () => ({
  getGisOgcPoc: (...args: unknown[]) => mocks.getGisOgcPoc(...args),
}));

describe("GisQgisTools", () => {
  beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("scarica il file pronto con un solo pulsante", async () => {
    const createObjectURL = vi.fn(() => "blob:qgis");
    const revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const blob = new Blob(["qgz"]);
    mocks.createGisReadyQgisProject.mockResolvedValue(blob);

    render(<GisQgisTools token="token" />);
    fireEvent.click(screen.getByRole("button", { name: "Apri in QGIS" }));

    expect(screen.getByRole("button", { name: "Preparo il file..." })).toBeDisabled();
    expect(await screen.findByRole("status")).toHaveTextContent("Fai doppio clic su Mappe-GAIA");
    expect(mocks.createGisReadyQgisProject).toHaveBeenCalledWith("token");
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:qgis");
  });

  test("mostra un errore comprensibile se il file non si prepara", async () => {
    mocks.createGisReadyQgisProject
      .mockRejectedValueOnce(new Error("Non hai ancora mappe"))
      .mockRejectedValueOnce("offline");
    render(<GisQgisTools token="token" />);
    fireEvent.click(screen.getByRole("button", { name: "Apri in QGIS" }));
    expect(await screen.findByText("Non hai ancora mappe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apri in QGIS" }));
    expect(await screen.findByText("Non riesco a preparare il file. Riprova.")).toBeInTheDocument();
  });

  test("mostra il piano OGC e i suoi errori", async () => {
    mocks.getGisOgcPoc
      .mockRejectedValueOnce(new Error("ogc offline"))
      .mockRejectedValueOnce("offline")
      .mockResolvedValueOnce({ recommended_server: "QGIS Server LTR", publishable_layer_count: 3 });
    render(<GisQgisTools token="token" />);
    const button = () => screen.getByRole("button", { name: "Verifica piano OGC" });
    fireEvent.click(button());
    expect(await screen.findByText("ogc offline")).toBeInTheDocument();
    fireEvent.click(button());
    expect(await screen.findByText("Piano OGC non disponibile")).toBeInTheDocument();
    fireEvent.click(button());
    expect(await screen.findByText("QGIS Server LTR")).toBeInTheDocument();
    expect(within(screen.getByRole("status")).getByText("3")).toBeInTheDocument();
  });
});
