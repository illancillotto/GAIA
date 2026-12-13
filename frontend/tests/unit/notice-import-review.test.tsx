import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ImportDetail } from "@/components/ruolo/notice-register/import-detail";
import type { ImportBatch, ImportRow } from "@/components/ruolo/notice-register/import-client";
import { ImportWorkspace } from "@/components/ruolo/notice-register/import-workspace";
import { RegisterTimeline } from "@/components/ruolo/notice-register/timeline";
import { jsonResponse } from "./notice-register-fixtures";

const API = "/api/ruolo/tributi/registro-avvisi";
let batch: ImportBatch;
let row: ImportRow;
let evidence: Record<string, unknown>[];
let writes: { path: string; body: unknown }[];
let pdfFails: boolean;
let pdfReads: string[];

beforeEach(() => {
  batch = { id: "batch-1", filename: "pdf-e-cartoline-nas.json", source: "atti_2023_file", status: "confirmed", digest: "abc",
    parser_version: "v1", actor_id: 1, confirmed_by: 1, reason: "Verifica", created_at: "2026-12-11", confirmed_at: "2026-12-11",
    summary: { rows: 1, ignored_non_operational: 0, outcomes: { review: 1 }, anomalies: { raccomandata_non_trovata: 1 } } };
  row = { id: "row-1", row_number: 1, source_key: "cartolina_ar:x.pdf", fingerprint: "fp", document_id: null, outcome: "review",
    anomalies: ["raccomandata_non_trovata"], resolution: null,
    payload: { document_number: "x.pdf", tax_code: null, positions: [], original: {}, name: "ROSSI MARIO", act_number: null, file: { name: "x.pdf" },
      suggestions: [{ act_number: "2023_0001", name: "ROSSI MARIO", tracking_code: "201774450773" }, { act_number: "2023_0002", name: "ROSSI MARIA", tracking_code: null }] } };
  evidence = []; writes = []; pdfFails = false; pdfReads = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, "http://localhost");
    if (init.method === "POST") {
      const body = JSON.parse(String(init.body));
      writes.push({ path: url.pathname, body });
      if (url.pathname.endsWith("/abbinamento")) row = { ...row, resolution: { decision: body.decision, actor_id: 1, reason: body.reason, decided_at: "2026-12-11", document_version: null, document_id: null, evidence_id: null } };
      return jsonResponse(url.pathname.endsWith("/abbinamento") ? row : batch);
    }
    if (url.pathname.endsWith("/file")) {
      pdfReads.push(url.pathname);
      return pdfFails ? jsonResponse({ detail: "Cartelle NAS non raggiungibili: riprovare" }, 502) : new Response("%PDF");
    }
    if (url.pathname.endsWith("/righe")) return jsonResponse({ items: [row], total: 1, page: 1, page_size: 10 });
    if (url.pathname.endsWith("/evidenze")) return jsonResponse({ items: evidence, total: evidence.length, page: 1, page_size: 10 });
    return jsonResponse(batch);
  }));
  vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(() => "blob:test"); static revokeObjectURL = vi.fn(); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function open(canEdit = true) {
  render(<ImportDetail token="token" batchId="batch-1" canEdit={canEdit} onSelect={vi.fn()} />);
  await screen.findByText("Riga 1 | x.pdf");
}

it("opens the NAS file on request, then links it to the chosen act", async () => {
  await open();
  expect(screen.getByText("Da abbinare | Nominativo: ROSSI MARIO")).toBeVisible();
  expect(pdfReads).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Apri PDF" }));
  expect(await screen.findByTitle("PDF x.pdf")).toHaveAttribute("src", "blob:test");
  expect(pdfReads).toEqual([`${API}/importazioni/batch-1/righe/row-1/file`]);
  fireEvent.click(screen.getByRole("button", { name: "Chiudi PDF" }));
  expect(screen.queryByTitle("PDF x.pdf")).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");

  const form = screen.getByRole("form", { name: "Registra decisione" });
  const number = within(form).getByLabelText("Numero atto");
  expect(number).toHaveValue("2023_0001");
  fireEvent.click(within(form).getByRole("button", { name: "2023_0002 | ROSSI MARIA | senza raccomandata" }));
  expect(number).toHaveValue("2023_0002");
  fireEvent.change(number, { target: { value: " 2023_0003 " } });
  fireEvent.change(within(form).getByLabelText("Motivo della decisione"), { target: { value: " Letta la cartolina " } });
  fireEvent.click(within(form).getByRole("checkbox"));
  fireEvent.submit(form);
  expect(await screen.findByText(/Abbina all'atto \| Operatore #1/)).toBeVisible();
  expect(screen.getByText(/Abbinamento deciso/)).toBeVisible();
  expect(writes).toEqual([{ path: `${API}/importazioni/batch-1/righe/row-1/abbinamento`,
    body: { decision: "associate", act_number: "2023_0003", fingerprint: "fp", reason: "Letta la cartolina", confirmed: true } }]);
});

it("discards a file without an act number and reports unreadable files", async () => {
  row = { ...row, payload: { ...row.payload, name: null, suggestions: undefined } };
  pdfFails = true;
  await open();
  expect(screen.getByText("Da abbinare | Nominativo: non indicato")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Apri PDF" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Cartelle NAS non raggiungibili");
  const form = screen.getByRole("form", { name: "Registra decisione" });
  expect(within(form).getByLabelText("Numero atto")).toHaveValue("");
  fireEvent.change(within(form).getByLabelText("Decisione"), { target: { value: "discard" } });
  expect(within(form).queryByLabelText("Numero atto")).toBeNull();
  fireEvent.submit(form);
  await screen.findByText(/Scarta: non riguarda gli Atti 2023 \|/);
  expect(writes[0].body).toMatchObject({ decision: "discard", act_number: null, confirmed: false });
});

it("retries the open rows after other imports", async () => {
  await open();
  fireEvent.submit(screen.getByRole("form", { name: "Riprova abbinamenti aperti" }));
  await waitFor(() => expect(writes).toEqual([{ path: `${API}/importazioni/batch-1/abbinamenti`,
    body: { confirmed: true, reason: "Nuovo tentativo dopo altre importazioni" } }]));
});

it("offers no decision to viewers or before the confirmation", async () => {
  await open(false);
  expect(screen.queryByRole("form")).toBeNull();
  cleanup();
  batch = { ...batch, status: "preview" };
  await open();
  expect(screen.getByText("Si abbina dopo la conferma dell'importazione.")).toBeVisible();
  expect(screen.queryByRole("form", { name: "Riprova abbinamenti aperti" })).toBeNull();
});

it("starts the two imports from their own forms", async () => {
  render(<ImportWorkspace token="token" canEdit onSelect={vi.fn()} />);
  expect(screen.getByLabelText(/Excel distinte Atti 2023/)).toBeRequired();
  fireEvent.submit(screen.getByRole("form", { name: "Cerca PDF e cartoline sul NAS" }));
  await screen.findByText("Riga 1 | x.pdf");
  expect(writes).toEqual([{ path: `${API}/importazioni/atti-2023/file`, body: {} }]);
});

it("shows linked scans among the evidence of the act", async () => {
  const common = { source_key: "k", attempt_id: null, occurred_on: null, original_json: {} };
  evidence = [
    { ...common, id: "e1", source_system: "atti_2023_file", kind: "cartolina_ar", reference: "Cartolina x.pdf" },
    { ...common, id: "e2", source_system: "manual", kind: "ricevuta", reference: "Ricevuta" },
  ];
  render(<RegisterTimeline token="token" documentId="doc-1" />);
  expect(await screen.findByText(/Cartolina di ritorno/)).toBeVisible();
  expect(screen.getByText(/^ricevuta \|/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Apri PDF" }));
  await screen.findByTitle("PDF Cartolina x.pdf");
  expect(pdfReads).toEqual([`${API}/doc-1/evidenze/e1/file`]);
});
