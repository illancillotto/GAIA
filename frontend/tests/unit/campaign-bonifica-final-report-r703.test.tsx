import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  csvDuration: string;
  csvSource: string;
};

const EXPORT_CASES: ExportCase[] = [
  { name: "riepilogo vuoto: fallback sullo stato del job", summary: {}, row: {}, csvDuration: "", csvSource: "" },
  {
    name: "contatori dello stato null: fallback a zero",
    summary: {},
    status: { records_synced: null, records_skipped: null, records_errors: null, last_finished_at: null },
    row: { records_synced: 0, records_skipped: 0, records_errors: 0, generated_at: null },
    csvDuration: "",
    csvSource: "",
  },
  {
    name: "campi del riepilogo tipizzati prevalgono sullo stato",
    summary: { entity: "custom", outcome: "completed", generated_at: "2026-10-20T10:00:00Z", records_synced: 9, records_skipped: 0, records_errors: 0 },
    row: { outcome: "completed", generated_at: "2026-10-20T10:00:00Z", records_synced: 9, records_skipped: 0, records_errors: 0 },
    csvDuration: "",
    csvSource: "",
  },
  {
    name: "campi del riepilogo con tipo errato: fallback sullo stato",
    summary: { entity: 3, outcome: null, generated_at: 5, records_synced: "9", records_skipped: null, records_errors: true },
    row: {},
    csvDuration: "",
    csvSource: "",
  },
  { name: "numeri come numeri", summary: { source_total: 13, duration_seconds: 75 }, row: { source_total: 13, duration_seconds: 75 }, csvDuration: "75", csvSource: "13" },
  { name: "numeri come stringhe", summary: { source_total: "13", duration_seconds: "75" }, row: { source_total: 13, duration_seconds: 75 }, csvDuration: "75", csvSource: "13" },
  { name: "stringhe vuote valgono zero", summary: { source_total: "", duration_seconds: "" }, row: { source_total: 0, duration_seconds: 0 }, csvDuration: "0", csvSource: "0" },
  {
    name: "stringhe non numeriche: sorgente null, durata NaN",
    summary: { source_total: "abc", duration_seconds: "x" },
    row: { source_total: null, duration_seconds: null },
    csvDuration: "NaN",
    csvSource: "",
  },
  {
    name: "sorgente infinita scartata, durata infinita conservata",
    summary: { source_total: "Infinity", duration_seconds: "Infinity" },
    row: { source_total: null, duration_seconds: null },
    csvDuration: "Infinity",
    csvSource: "",
  },
  { name: "sorgente negativa conservata nel report", summary: { source_total: -2 }, row: { source_total: -2 }, csvDuration: "", csvSource: "-2" },
  {
    name: "tipi non numerici ne stringa: null",
    summary: { source_total: true, duration_seconds: { a: 1 } },
    row: {},
    csvDuration: "",
    csvSource: "",
  },
  { name: "valori espliciti null", summary: { source_total: null, duration_seconds: null, range_used: null, error_preview: null }, row: {}, csvDuration: "", csvSource: "" },
  { name: "range completo", summary: { range_used: { date_from: "2026-01-01", date_to: "2026-02-01" } }, row: { date_from: "2026-01-01", date_to: "2026-02-01" }, csvDuration: "", csvSource: "" },
  { name: "range parziale e tipi errati", summary: { range_used: { date_from: 1, date_to: "2026-02-01" } }, row: { date_to: "2026-02-01" }, csvDuration: "", csvSource: "" },
  { name: "range non oggetto", summary: { range_used: "2026-01-01" }, row: {}, csvDuration: "", csvSource: "" },
  { name: "anteprima errori filtrata alle stringhe", summary: { error_preview: ["a", 1, null, "b", {}] }, row: { error_preview: "a | b" }, csvDuration: "", csvSource: "" },
  { name: "anteprima errori non array", summary: { error_preview: "solo testo" }, row: {}, csvDuration: "", csvSource: "" },
];

function setup(status: BonificaSyncEntityStatus) {
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role: "admin" } as unknown as CurrentUser);
  apiMocks.getBonificaSyncStatus.mockResolvedValue({ entities: { [status.entity]: status } });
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

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("report finale: normalizzazione del riepilogo persistito nel job", () => {
  test.each(EXPORT_CASES)("$name", async ({ summary, status, row, csvDuration, csvSource }) => {
    setup({ ...BASE, ...status, params_json: { report_summary: summary } });
    await renderLoaded();

    const { json, csv } = await exportBoth();

    expect(json).toEqual([{ ...FALLBACK_ROW, ...row }]);
    expect(csv).toHaveLength(2);
    const cells = csv[1].split(",");
    expect(cells[5]).toBe(`"${csvDuration}"`);
    expect(cells[6]).toBe(`"${csvSource}"`);
  });

  test("le chiavi ereditate dal prototipo del riepilogo vengono lette", async () => {
    const summary = Object.create({ source_total: "9", duration_seconds: 4, range_used: { date_from: "2026-03-01" }, error_preview: ["eredita"] });
    setup({ ...BASE, params_json: { report_summary: summary } });
    await renderLoaded();

    const { json } = await exportBoth();

    expect(json).toEqual([{ ...FALLBACK_ROW, source_total: 9, duration_seconds: 4, date_from: "2026-03-01", error_preview: "eredita" }]);
  });

  test.each([
    ["riepilogo assente", null],
    ["riepilogo stringa", "testo"],
    ["riepilogo numero", 7],
    ["riepilogo zero", 0],
  ])("%s: nessun report", async (_label, summary) => {
    setup({ ...BASE, params_json: { report_summary: summary } });
    await renderLoaded();

    expect(screen.getByText("Nessun report finale disponibile")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Esporta JSON" })).not.toBeInTheDocument();
  });
});
