import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniBonificaSyncWorkspace } from "@/components/elaborazioni/bonifica-sync-workspace";
import type { BonificaOristaneseCredential, BonificaSyncEntityStatus, CurrentUser } from "@/types/api";

const apiMocks = vi.hoisted(() => ({
  deleteBonificaSyncJob: vi.fn(),
  getBonificaSyncStatus: vi.fn(),
  getCurrentUser: vi.fn(),
  listBonificaOristaneseCredentials: vi.fn(),
  runBonificaSync: vi.fn(),
}));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const BASE: BonificaSyncEntityStatus = {
  job_id: "job-1",
  entity: "reports",
  status: "failed",
  last_started_at: null,
  last_finished_at: "2026-10-19T08:00:00Z",
  records_synced: 4,
  records_skipped: 1,
  records_errors: 2,
  error_detail: null,
  params_json: null,
};

const FALLBACK_ROW = {
  entity: "reports",
  label: "Segnalazioni",
  job_id: "job-1",
  outcome: "failed",
  generated_at: "2026-10-19T08:00:00Z",
  duration_seconds: null,
  source_total: null,
  records_synced: 4,
  records_skipped: 1,
  records_errors: 2,
  date_from: null,
  date_to: null,
  error_preview: "",
};

type ExportCase = {
  name: string;
  summary: Record<string, unknown>;
  status?: Partial<BonificaSyncEntityStatus>;
  row: Partial<typeof FALLBACK_ROW>;
  csvSource: string;
  range: string;
};

const EXPORT_CASES: ExportCase[] = [
  { name: "sorgente zero conservata", summary: { source_total: 0 }, row: { source_total: 0 }, csvSource: "0", range: "Non applicabile" },
  { name: "sorgente zero negativo", summary: { source_total: -0 }, row: { source_total: 0 }, csvSource: "0", range: "Non applicabile" },
  { name: "sorgente stringa zero", summary: { source_total: "0" }, row: { source_total: 0 }, csvSource: "0", range: "Non applicabile" },
  { name: "sorgente NaN numerica", summary: { source_total: Number.NaN }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "sorgente stringa NaN", summary: { source_total: "NaN" }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "sorgente meno infinito", summary: { source_total: Number.NEGATIVE_INFINITY }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "sorgente decimale", summary: { source_total: "2.5" }, row: { source_total: 2.5 }, csvSource: "2.5", range: "Non applicabile" },
  { name: "range array vuoto", summary: { range_used: [] }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "range zero", summary: { range_used: 0 }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "range false", summary: { range_used: false }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "range stringa vuota", summary: { range_used: "" }, row: {}, csvSource: "", range: "Non applicabile" },
  { name: "range oggetto vuoto", summary: { range_used: {} }, row: {}, csvSource: "", range: "Non applicabile" },
  {
    name: "range con date vuote conservate",
    summary: { range_used: { date_from: "", date_to: "" } },
    row: { date_from: "", date_to: "" },
    csvSource: "",
    range: "Non applicabile",
  },
  {
    name: "range con date null",
    summary: { range_used: { date_from: null, date_to: undefined } },
    row: {},
    csvSource: "",
    range: "Non applicabile",
  },
  {
    name: "range con sola data finale",
    summary: { range_used: { date_to: "2026-02-01" } },
    row: { date_to: "2026-02-01" },
    csvSource: "",
    range: "? → 2026-02-01",
  },
  {
    name: "range con date oggetto",
    summary: { range_used: { date_from: { v: 1 }, date_to: ["2026-02-01"] } },
    row: {},
    csvSource: "",
    range: "Non applicabile",
  },
  {
    name: "esito e data vuoti conservati",
    summary: { outcome: "", generated_at: "" },
    row: { outcome: "", generated_at: "" },
    csvSource: "",
    range: "Non applicabile",
  },
  {
    name: "esito e data con tipo errato e stato senza data",
    summary: { outcome: 0, generated_at: false },
    status: { status: "completed", last_finished_at: null },
    row: { outcome: "completed", generated_at: null },
    csvSource: "",
    range: "Non applicabile",
  },
  {
    name: "contatori zero del riepilogo prevalgono",
    summary: { records_synced: 0, records_skipped: 0, records_errors: 0 },
    row: { records_synced: 0, records_skipped: 0, records_errors: 0 },
    csvSource: "",
    range: "Non applicabile",
  },
];

function setup(...statuses: BonificaSyncEntityStatus[]) {
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role: "admin" } as unknown as CurrentUser);
  apiMocks.getBonificaSyncStatus.mockResolvedValue({ entities: Object.fromEntries(statuses.map((status) => [status.entity, status])) });
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
}

async function renderLoaded() {
  render(<ElaborazioniBonificaSyncWorkspace />);
  await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
}

async function exportBoth(): Promise<{ json: Array<Record<string, unknown>>; csv: string[] }> {
  const blobs: Blob[] = [];
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: (blob: Blob) => {
      blobs.push(blob);
      return `blob:${blobs.length}`;
    },
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  fireEvent.click(screen.getByRole("button", { name: "Esporta JSON" }));
  fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
  return { json: JSON.parse(await blobs[0].text()), csv: (await blobs[1].text()).split("\n") };
}

function tableRow(entityKey: string): HTMLElement {
  const cell = within(screen.getByRole("table"))
    .getAllByText(entityKey)
    .find((node) => node.tagName === "P" && node.className.includes("text-gray-400"));
  return cell?.closest("tr") as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("report finale R1056: casi limite dei fallback del riepilogo", () => {
  test.each(EXPORT_CASES)("$name", async ({ summary, status, row, csvSource, range }) => {
    setup({ ...BASE, ...status, params_json: { report_summary: summary } });
    await renderLoaded();

    expect(screen.getByText(range)).toBeInTheDocument();
    const { json, csv } = await exportBoth();

    expect(json).toEqual([{ ...FALLBACK_ROW, ...row }]);
    expect(csv).toHaveLength(2);
    expect(csv[1].split(",")[6]).toBe(`"${csvSource}"`);
  });

  test.each([
    ["entita del riepilogo stringa", "Etichetta riepilogo", "Etichetta riepilogo", 1],
    ["entita del riepilogo con tipo errato", 7, "custom_extra", 2],
    ["entita del riepilogo assente", undefined, "custom_extra", 2],
  ])("%s: etichetta della card per entita sconosciuta", async (_label, entity, text, count) => {
    setup({ ...BASE, entity: "custom_extra", params_json: { report_summary: { entity } } });
    await renderLoaded();

    const card = screen.getByText("Range").closest(".rounded-2xl") as HTMLElement;
    expect(within(card).getAllByText(text)).toHaveLength(count);
  });
});

describe("dettaglio stato R1056: range dai parametri del job", () => {
  test.each([
    ["date stringa", { date_from: "2026-01-01", date_to: "2026-02-01" }, "Range 2026-01-01 → 2026-02-01"],
    ["data iniziale non stringa", { date_from: 3, date_to: "2026-02-01" }, "Range ? → 2026-02-01"],
    ["data finale null", { date_from: "2026-01-01", date_to: null }, "Range 2026-01-01 → ?"],
    ["date vuote", { date_from: "", date_to: "" }, "—"],
    ["date con tipo errato", { date_from: false, date_to: { v: 1 } }, "—"],
  ])("%s", async (_label, params, detail) => {
    setup({ ...BASE, status: "completed", params_json: params });
    await renderLoaded();

    expect(tableRow("reports").querySelector("td.truncate")?.textContent).toBe(detail);
  });
});
