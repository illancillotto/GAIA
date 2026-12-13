import * as XLSX from "xlsx";

import type { CatAnagraficaBulkJobItem, CatAnagraficaBulkRowResult, CatDistrettoExportJob, CatIntestatario } from "@/types/catasto";

export function describeExportJob(job: CatDistrettoExportJob): string {
  const count = job.scope_values?.length ?? 1;
  if (job.scope_kind === "comuni") {
    return count > 1 ? `${count} comuni` : `Comune ${job.nome_distretto ?? job.num_distretto}`;
  }
  if (count > 1) return `${count} distretti (${job.num_distretto})`;
  return `Distretto ${job.num_distretto}${job.nome_distretto ? ` · ${job.nome_distretto}` : ""}`;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^\w]/g, "_");
}

function pickColumn(headers: string[], aliases: string[]): string | null {
  const set = new Set(headers);
  for (const a of aliases) {
    if (set.has(a)) return a;
  }
  return null;
}

export function formatHaFromMq(value: unknown): string {
  if (value == null) return "—";
  const mq = typeof value === "number" ? value : Number(value);
  const ha = (Number.isFinite(mq) ? mq : 0) / 10_000;
  return `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ha)} ha`;
}

export function intestatarioDisplayName(intestatario: CatIntestatario): string {
  return (
    intestatario.denominazione ??
    intestatario.ragione_sociale ??
    [intestatario.cognome, intestatario.nome].filter(Boolean).join(" ")
  );
}

export function jobStatusToneClass(status: BulkOperationHistoryItem["status"]): string {
  if (status === "completed") return "bg-emerald-50 text-emerald-700";
  if (status === "failed") return "bg-red-50 text-red-700";
  return "bg-blue-50 text-blue-700";
}

export function formatJobStatus(status: BulkOperationHistoryItem["status"]): string {
  if (status === "pending") return "IN CODA";
  if (status === "processing") return "IN ELABORAZIONE";
  if (status === "completed") return "COMPLETATO";
  return "FALLITO";
}

export type BulkSummary = {
  total: number;
  found: number;
  notFound: number;
  multiple: number;
  invalid: number;
  error: number;
};

export type BulkOperationHistoryItem = CatAnagraficaBulkJobItem;
export const BULK_JOB_POLL_INTERVAL_MS = 1500;

export type ExportScopeKind = "distretti" | "comuni";
export type ExportFormat = "csv" | "xlsx";

export type BulkProgressState = {
  open: boolean;
  processed: number;
  total: number;
  currentLabel: string;
  phase: "idle" | "processing" | "completed" | "error";
};

const SUMMARY_COUNTER_BY_ESITO = new Map<string, Exclude<keyof BulkSummary, "total">>([
  ["FOUND", "found"], ["NOT_FOUND", "notFound"], ["MULTIPLE_MATCHES", "multiple"], ["INVALID_ROW", "invalid"], ["ERROR", "error"],
]);

export function buildSummary(results: CatAnagraficaBulkRowResult[]): BulkSummary {
  const s: BulkSummary = { total: results.length, found: 0, notFound: 0, multiple: 0, invalid: 0, error: 0 };
  for (const r of results) {
    const counter = SUMMARY_COUNTER_BY_ESITO.get(r.esito);
    if (counter) s[counter] += 1;
  }
  return s;
}

export function formatOperationKind(kind: BulkOperationHistoryItem["kind"]): string {
  if (kind === "CF_PIVA_PARTICELLE") return "CF/P.IVA -> Particelle";
  if (kind === "COMUNE_FOGLIO_PARTICELLA_INTESTATARI") return "Particelle -> Intestatari";
  return "Tipo non rilevato";
}

export function bulkJobExportFilename(kind: BulkOperationHistoryItem["kind"] | null, format: ExportFormat): string {
  return `${kind === "CF_PIVA_PARTICELLE" ? "catasto-intestatari-da-cf" : "catasto-intestatari"}.${format}`;
}

function inferKindFromHeaders(headers: string[]): "CF_PIVA_PARTICELLE" | "COMUNE_FOGLIO_PARTICELLA_INTESTATARI" {
  const comuneKey = pickColumn(headers, ["comune", "codice_comune", "nome_comune"]);
  const foglioKey = pickColumn(headers, ["foglio"]);
  const particellaKey = pickColumn(headers, ["particella", "mappale"]);
  const cfKey = pickColumn(headers, ["codice_fiscale", "cf"]);
  const pivaKey = pickColumn(headers, ["partita_iva", "piva", "iva"]);

  const hasCadastral = Boolean(comuneKey && foglioKey && particellaKey);
  const hasTax = Boolean(cfKey || pivaKey);

  if (hasTax && !hasCadastral) return "CF_PIVA_PARTICELLE";
  return "COMUNE_FOGLIO_PARTICELLA_INTESTATARI";
}

export async function readFileHeadersOnly(
  file: File,
): Promise<{ kind: "CF_PIVA_PARTICELLE" | "COMUNE_FOGLIO_PARTICELLA_INTESTATARI" }> {
  const ext = file.name.toLowerCase().split(".").pop();

  const toHeaderRow = (worksheet: XLSX.WorkSheet): unknown[] => {
    return XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: null, raw: false })[0] ?? [];
  };

  let workbook: XLSX.WorkBook;
  if (ext === "csv") {
    const text = await file.text();
    workbook = XLSX.read(text, { type: "string" });
  } else {
    const buf = await file.arrayBuffer();
    workbook = XLSX.read(buf, { type: "array" });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("File vuoto o senza fogli leggibili.");
  }
  const sheet = workbook.Sheets[firstSheetName];
  const headerRow = toHeaderRow(sheet);
  if (headerRow.length === 0) {
    throw new Error("File vuoto o senza intestazioni.");
  }

  const headers = headerRow.map(normHeader).filter(Boolean);
  const kind = inferKindFromHeaders(headers);

  const comuneKey = pickColumn(headers, ["comune", "codice_comune", "nome_comune"]);
  const foglioKey = pickColumn(headers, ["foglio"]);
  const particellaKey = pickColumn(headers, ["particella", "mappale"]);
  if (kind !== "CF_PIVA_PARTICELLE") {
    if (!comuneKey || !foglioKey || !particellaKey) {
      throw new Error("Colonne minime mancanti. Richieste: comune, foglio, particella (opzionali: sezione, sub). Nel campo comune puoi usare nome comune, codice Capacitas numerico o codice catastale/Belfiore.");
    }
  }
  return { kind };
}

export const BULK_TEMPLATE_GROUPS = [
  {
    label: "Template CF/P.IVA → Particelle",
    rows: [{ codice_fiscale: "RSSMRA80A01H501U", partita_iva: "" }],
    filenameStem: "template-cf-piva-particelle",
  },
  {
    label: "Template Particelle → Intestatari",
    rows: [{ comune: "A357", sezione: "", foglio: "5", particella: "120", sub: "" }],
    filenameStem: "template-particelle-intestatari",
  },
];

export function downloadTemplateCsv(rows: Record<string, string>[], filenameStem: string): void {
  const sheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(sheet);
  triggerDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${filenameStem}.csv`);
}

export function downloadTemplateExcel(rows: Record<string, string>[], filenameStem: string): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "template");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  triggerDownload(
    new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `${filenameStem}.xlsx`,
  );
}
