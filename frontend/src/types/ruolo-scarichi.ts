/** Amounts and surfaces arrive as decimal text and are never recomputed in the browser. */
export type RunSummary = { id: string; version: number; status: string; amount: string; allocated: string };

export type ScarichiYear = {
  year: number; closed: boolean; amount: string | null; amount_source: string | null; act_reference: string | null;
  notice_text: string | null; payment_text: string | null; notices_cleared: boolean; clearance_note: string | null;
  areas: number; unverified: number; surface: string; payers: number; held: number; runs: RunSummary[]; approved_run_id: string | null;
};

export type ScarichiIndex = { kind: "category" | "basin"; code: string; value: string; source: string | null; verified: boolean };

export type ScarichiPayer = {
  tax_code: string; name: string; subject_id: string | null; pec: string | null; address: string | null; city: string | null; cap: string | null;
  hold_reason: string | null; requested_amount: string | null; requested_reference: string | null;
};

export type ImportSummary = { id: string; filename: string; sha256: string; status: string; created_at: string };

export type ScarichiYearDetail = ScarichiYear & { indexes: ScarichiIndex[]; payer_rows: ScarichiPayer[]; imports: ImportSummary[] };

export type ImportPreview = ImportSummary & {
  year: number; sheet: string; areas: number; payers: number; surface: string; suggested_amount: string | null;
  anomalies: { severity: string; code: string; message: string; row: number | null }[];
};

export type ScarichiArea = {
  id: string; tax_code: string; category: string; basin: string; name: string; surface: string; municipality: string | null;
  provenance: string; source_year: number | null; source_row: number | null; verified: boolean; excluded_reason: string | null;
};

export type RunPayer = { tax_code: string; name: string; surface: string; weighted: string; amount: string };

export type ScarichiRun = RunSummary & {
  year: number; residual: string; coefficient: string; rules_version: string; payers: RunPayer[];
  anomalies: { code: string; message: string }[];
  reconciliation: { expected_total: string; compared: number; differences: { tax_code: string; expected: string; amount: string }[] } | null;
};

export type Simulation = { amount: string; allocated: string; residual: string; coefficient: string; payers: RunPayer[] };

export type ComparisonRow = { tax_code: string; name: string; amount: string; previous: string; difference: string; variation: string | null; flagged: boolean };

export type MatrixCell = {
  amount: string | null; hold_reason: string | null; requested_amount: string | null; requested_reference: string | null;
  notice: { id: string; status: string; outdated: boolean } | null;
};

export type MatrixRow = { tax_code: string; name: string; subject_id: string | null; total: string; years: Record<string, MatrixCell> };

export type Matrix = { years: number[]; items: MatrixRow[] };

export type RequestedStatus = "rejected" | "conflict" | "valid" | "equal";

export type RequestedPreview = {
  sha256: string; total: string; counts: Record<RequestedStatus, number>;
  rows: { row: number; tax_code: string | null; year: number | null; amount: string | null; reference: string | null; name: string | null; status: RequestedStatus; message: string | null }[];
};

export type ScarichiNotice = {
  id: string; tax_code: string; name: string; total: string; status: string; sha256: string; protocol_reference: string | null;
  cancel_reason: string | null; positions: { year: number; amount: string }[];
};

export type AuditRow = { id: number; action: string; entity: string; before: unknown; after: unknown; reason: string | null; actor_id: number; created_at: string };
