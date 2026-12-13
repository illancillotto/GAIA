import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ParticelleSearchWorkspace } from "@/components/catasto/particelle-search-workspace";
import type { CatParticella } from "@/types/catasto";

const apiMocks = vi.hoisted(() => ({ catastoListParticelle: vi.fn() }));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api/catasto", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: () => null,
}));

function particella(overrides: Partial<CatParticella>): CatParticella {
  return {
    comune_id: "c1",
    id: "p1",
    national_code: null,
    cod_comune_capacitas: 165,
    codice_catastale: "G286",
    nome_comune: "Palmas Arborea",
    sezione_catastale: null,
    foglio: "5",
    particella: "120",
    subalterno: null,
    cfm: null,
    superficie_mq: null,
    superficie_grafica_mq: null,
    num_distretto: "08",
    nome_distretto: "Distretto 8",
    source_type: "capacitas",
    capacitas_last_sync_at: null,
    capacitas_last_sync_status: null,
    capacitas_last_sync_error: null,
    capacitas_last_sync_job_id: null,
    valid_from: "2026-01-01",
    valid_to: null,
    is_current: true,
    suppressed: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ha_anagrafica: true,
    utenza_cf: "RSSMRA80A01H501T",
    utenza_denominazione: "Rossi Mario",
    indice_key: null,
    indice_label: null,
    indice_hectares_reference: null,
    indice_irriguo_coltura: null,
    indice_irriguo_gruppo_coltura: null,
    indice_irriguo_anno_riferimento: null,
    swapped_capacitas: null,
    ...overrides,
  };
}

function bodyRows(): HTMLElement[] {
  const table = screen.getByRole("table");
  return within(table).getAllByRole("row").slice(1);
}

function cellsOf(row: HTMLElement): HTMLElement[] {
  return within(row).getAllByRole("cell");
}

beforeEach(() => {
  apiMocks.catastoListParticelle.mockReset();
  authMocks.getStoredAccessToken.mockReset();
  authMocks.getStoredAccessToken.mockReturnValue("token");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ParticelleSearchWorkspace columns", () => {
  test("keeps header order and maps each surface to its own column", async () => {
    apiMocks.catastoListParticelle.mockResolvedValueOnce([
      particella({ id: "p1", superficie_mq: "25000", superficie_grafica_mq: null }),
      particella({ id: "p2", foglio: "6", superficie_mq: "", superficie_grafica_mq: "12345" }),
      particella({ id: "p3", foglio: "7", superficie_mq: "abc", superficie_grafica_mq: "0" }),
    ]);
    render(<ParticelleSearchWorkspace />);
    await waitFor(() => expect(screen.getByText("3 righe (max 200)")).toBeInTheDocument());

    const headers = within(screen.getByRole("table"))
      .getAllByRole("columnheader")
      .map((header) => header.textContent?.trim());
    expect(headers).toEqual([
      "",
      "Comune↕",
      "Riferimento",
      "Distretto↕",
      "Sup. catastale (ha)",
      "Sup. grafica (ha)",
      "CF / P.IVA",
      "Denominazione",
    ]);

    const surfaces = bodyRows().map((row) => {
      const cells = cellsOf(row);
      return [cells[2].textContent, cells[3].textContent, cells[4].textContent, cells[5].textContent];
    });
    expect(surfaces).toEqual([
      ["Fg.5 Part.120", "08", "2,50 ha", "—"],
      ["Fg.6 Part.120", "08", "—", "1,23 ha"],
      ["Fg.7 Part.120", "08", "0,00 ha", "0,00 ha"],
    ]);

    for (const row of bodyRows()) {
      const cells = cellsOf(row);
      for (const cell of [cells[4], cells[5]]) {
        const span = cell.firstElementChild as HTMLElement;
        expect(span.tagName).toBe("SPAN");
        expect(span.className).toBe("text-sm text-gray-700");
      }
    }
  });
});
