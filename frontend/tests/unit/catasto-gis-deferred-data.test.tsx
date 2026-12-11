import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import ParcelOwnerFallback from "@/app/catasto/gis/ParcelOwnerFallback";
import { useAdeReport } from "@/app/catasto/gis/use-ade-report";
import { usePopupTitolare } from "@/app/catasto/gis/use-popup-titolare";
import type { ParticellaPopupData, ParticellaPopupTitolare } from "@/types/gis";

const api = vi.hoisted(() => ({ getTitolare: vi.fn(), getReport: vi.fn() }));
vi.mock("@/lib/api/catasto-gis-popup", () => ({ catastoGisGetPopupTitolare: api.getTitolare }));
vi.mock("@/lib/api/catasto", () => ({
  catastoGisGetAdeAlignmentReport: api.getReport,
}));

const owner = { denominazione: "Rossi Mario", source: "capacitas" } as ParticellaPopupTitolare;
const parcel = (id: string, titolare: ParticellaPopupTitolare | null = null) =>
  ({ id, titolare, missing_fields: titolare ? [] : ["comune", "titolare"] }) as unknown as ParticellaPopupData;

beforeEach(() => vi.resetAllMocks());

describe("usePopupTitolare", () => {
  test("shows the parcel at once and adds the owner when it arrives", async () => {
    api.getTitolare.mockResolvedValue(owner);
    const base = parcel("p1");
    const { result } = renderHook(() => usePopupTitolare("token", base));
    expect(result.current).toEqual({ particella: base, status: "loading" });
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(api.getTitolare).toHaveBeenCalledExactlyOnceWith("token", "p1");
    expect(result.current.particella).toMatchObject({ titolare: owner, missing_fields: ["comune"] });
  });

  test("reports a missing owner and a failed lookup separately", async () => {
    api.getTitolare.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("offline"));
    const { result, rerender } = renderHook(({ base }) => usePopupTitolare("token", base), { initialProps: { base: parcel("p1") } });
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(result.current.particella?.titolare).toBeNull();
    rerender({ base: parcel("p2") });
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("failed"));
  });

  test("ignores the owner of a parcel that is no longer selected", async () => {
    let resolveFirst: (value: ParticellaPopupTitolare) => void = () => undefined;
    api.getTitolare
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(null);
    const { result, rerender } = renderHook(({ base }) => usePopupTitolare("token", base), { initialProps: { base: parcel("p1") } });
    const second = parcel("p2");
    rerender({ base: second });
    await act(async () => resolveFirst(owner));
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(result.current.particella).toBe(second);
  });

  test("does not search without a session, a parcel or a missing owner", () => {
    const known = parcel("p1", owner);
    expect(renderHook(() => usePopupTitolare("token", known)).result.current).toEqual({ particella: known, status: "idle" });
    expect(renderHook(() => usePopupTitolare("token", null)).result.current).toEqual({ particella: null, status: "idle" });
    const anonymous = parcel("p2");
    expect(renderHook(() => usePopupTitolare(null, anonymous)).result.current.status).toBe("idle");
    const preview = { ...parcel("p3"), is_preview: true };
    expect(renderHook(() => usePopupTitolare("token", preview)).result.current).toEqual({ particella: preview, status: "idle" });
    expect(api.getTitolare).not.toHaveBeenCalled();
  });
});

describe("useAdeReport", () => {
  test("loads the report on request", async () => {
    const report = { run_id: "run-1" };
    api.getReport.mockResolvedValue(report);
    const { result } = renderHook(() => useAdeReport("token"));
    expect(api.getReport).not.toHaveBeenCalled();
    await act(async () => result.current.loadReport("run-1"));
    expect(api.getReport).toHaveBeenCalledWith("token", "run-1", { geometryThresholdM: 1 });
    expect(result.current).toMatchObject({ report, loading: false, error: null });
  });

  test.each([[new Error("Report non disponibile"), "Report non disponibile"], ["offline", "Caricamento report AdE fallito."]])(
    "keeps the panel usable after %s",
    async (failure, message) => {
      api.getReport.mockRejectedValue(failure);
      const { result } = renderHook(() => useAdeReport("token"));
      await act(async () => result.current.loadReport("run-1"));
      expect(result.current).toMatchObject({ report: null, loading: false, error: message });
    },
  );

  test("needs a session", async () => {
    const { result } = renderHook(() => useAdeReport(null));
    await act(async () => result.current.loadReport("run-1"));
    expect(api.getReport).not.toHaveBeenCalled();
  });
});

test.each([
  ["loading", true, /Titolare in caricamento/],
  ["failed", true, /Ricerca del titolare non riuscita/],
  ["idle", true, /titolare non ancora riconciliato/],
  ["idle", false, /Nessun titolare collegato/],
] as const)("ParcelOwnerFallback %s, a ruolo %s", (status, hasRole, message) => {
  render(<ParcelOwnerFallback status={status} hasRole={hasRole} />);
  expect(screen.getByText(message)).toBeInTheDocument();
});
