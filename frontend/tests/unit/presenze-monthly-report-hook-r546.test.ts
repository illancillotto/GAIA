import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useMonthlyReport } from "@/app/presenze/giornaliera-individuale/use-monthly-sheet";
import type { PresenzeCollaborator } from "@/types/api";

const mocks = vi.hoisted(() => ({ people: vi.fn(), records: vi.fn(), token: vi.fn() }));
vi.mock("@/lib/api", () => ({ listAllPresenzeCollaborators: mocks.people, listPresenzeDailyRecords: mocks.records }));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));

const person = { id: "one", name: "Persona prova", employee_code: "135", contract_kind: "operaio" } as unknown as PresenzeCollaborator;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
});

describe("useMonthlyReport characterization (R546)", () => {
  it("loads the whole month once with the exact query and builds the report", async () => {
    mocks.records.mockResolvedValue({ total: 1, items: [{ work_date: "2026-02-03", ordinary_minutes: 420 }] });
    const { result } = renderHook(() => useMonthlyReport("2026-02", person, 0));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.records).toHaveBeenCalledTimes(1);
    expect(mocks.records).toHaveBeenCalledWith("token", {
      collaboratorId: "one", dateFrom: "2026-02-01", dateTo: "2026-02-28",
      pageSize: 100, includePunches: true, includeRawPayload: false,
    });
    expect(result.current.error).toBe("");
    expect(result.current.report?.days).toHaveLength(28);
  });

  it("surfaces the message of a thrown Error verbatim", async () => {
    mocks.records.mockRejectedValue(new Error("Servizio non raggiungibile"));
    const { result } = renderHook(() => useMonthlyReport("2026-02", person, 0));
    await waitFor(() => expect(result.current.error).toBe("Servizio non raggiungibile"));
    expect(result.current.loading).toBe(false);
    expect(result.current.report).toBeNull();
  });

  it("uses the generic fallback for non-Error rejections", async () => {
    mocks.records.mockRejectedValue({ detail: "boom" });
    const { result } = renderHook(() => useMonthlyReport("2026-02", person, 0));
    await waitFor(() => expect(result.current.error).toBe("Caricamento non riuscito."));
    expect(result.current.loading).toBe(false);
  });

  it("reports an incomplete month and an invalid month as Error messages", async () => {
    mocks.records.mockResolvedValue({ total: 2, items: [] });
    const incomplete = renderHook(() => useMonthlyReport("2026-02", person, 0));
    await waitFor(() => expect(incomplete.result.current.error).toBe("Dati mensili incompleti."));
    incomplete.unmount();
    const invalid = renderHook(() => useMonthlyReport("2026-13", person, 0));
    await waitFor(() => expect(invalid.result.current.error).toBe("Mese non valido"));
    expect(mocks.records).toHaveBeenCalledTimes(1);
  });

  it("does nothing without token, person or month", () => {
    mocks.token.mockReturnValue(null);
    expect(renderHook(() => useMonthlyReport("2026-02", person, 0)).result.current).toEqual({ report: null, error: "", loading: false });
    mocks.token.mockReturnValue("token");
    expect(renderHook(() => useMonthlyReport("2026-02", undefined, 0)).result.current.loading).toBe(false);
    expect(renderHook(() => useMonthlyReport("", person, 0)).result.current.loading).toBe(false);
    expect(mocks.records).not.toHaveBeenCalled();
  });
});
