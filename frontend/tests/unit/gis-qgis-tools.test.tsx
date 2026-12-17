import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { GisQgisTools } from "@/app/gis/strumenti/qgis-tools";

const mocks = vi.hoisted(() => ({ getGisOgcPoc: vi.fn() }));

vi.mock("@/lib/api/gis", () => ({
  getGisOgcPoc: (...args: unknown[]) => mocks.getGisOgcPoc(...args),
}));

describe("GisQgisTools", () => {
  beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()));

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
