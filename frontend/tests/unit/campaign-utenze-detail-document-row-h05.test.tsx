import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type {
  AnagraficaCompany,
  AnagraficaDocument,
  AnagraficaSubjectDetail,
  AnagraficaSubjectNasImportStatus,
  CurrentUser,
} from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(),
  clearStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn<typeof import("@/lib/api").getCurrentUser>(),
  getMyPermissions: vi.fn<typeof import("@/lib/api").getMyPermissions>(),
  getUtenzeSubject: vi.fn<typeof import("@/lib/api").getUtenzeSubject>(),
  getUtenzeSubjectPaymentNotices: vi.fn<typeof import("@/lib/api").getUtenzeSubjectPaymentNotices>(),
  getUtenzeSubjectNasImportStatus: vi.fn<typeof import("@/lib/api").getUtenzeSubjectNasImportStatus>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-h05" }),
  useRouter: () => api.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));
vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: api.getStoredAccessToken,
  clearStoredAccessToken: api.clearStoredAccessToken,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: api.getCurrentUser,
  getMyPermissions: api.getMyPermissions,
  getUtenzeSubject: api.getUtenzeSubject,
  getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: api.getUtenzeSubjectNasImportStatus,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "h05-token";
const timestamp = "2026-10-22T08:00:00Z";
const nasMessage = "H05 NAS pronto";

function userFixture(): CurrentUser {
  return {
    id: 505,
    username: "h05",
    email: "h05@example.invalid",
    role: "viewer",
    is_active: true,
    module_accessi: false,
    module_rete: false,
    module_inventario: false,
    module_catasto: false,
    module_utenze: true,
    module_operazioni: false,
    module_riordino: false,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: ["utenze"],
  };
}

function companyFixture(): AnagraficaCompany {
  return {
    subject_id: "subject-h05",
    ragione_sociale: "Azienda H05",
    partita_iva: "12345678901",
    codice_fiscale: null,
    forma_giuridica: null,
    sede_legale: null,
    comune_sede: null,
    cap: null,
    email_pec: null,
    telefono: null,
    note: null,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "document-h05",
    filename: "report-h05.pdf",
    relative_path: "report-h05.pdf",
    nas_path: "/archive/H/report-h05.pdf",
    extension: ".pdf",
    is_pdf: true,
    doc_type: "altro",
    classification_source: "manual",
    smart_category: "other",
    smart_category_label: "Altro da classificare",
    smart_priority: 10,
    smart_confidence: 0.2,
    smart_reason: null,
    content_classification_status: "not_started",
    content_category: null,
    content_category_label: null,
    content_confidence: null,
    content_reason: null,
    content_excerpt: null,
    content_classification_source: null,
    content_classified_at: null,
    content_classification_error: null,
    warnings: [],
    ...overrides,
  };
}

function subjectFixture(documents: AnagraficaDocument[]): AnagraficaSubjectDetail {
  return {
    id: "subject-h05",
    subject_type: "company",
    status: "active",
    source_system: "campaign-h05",
    source_external_id: null,
    source_name_raw: "Azienda H05",
    nas_folder_path: null,
    nas_folder_letter: null,
    requires_review: false,
    imported_at: null,
    created_at: timestamp,
    updated_at: timestamp,
    person: null,
    company: companyFixture(),
    documents,
    catasto_documents: [],
    audit_log: [],
  };
}

function nasStatus(): AnagraficaSubjectNasImportStatus {
  return {
    can_import_from_nas: false,
    missing_in_nas: true,
    matched_folder_path: null,
    matched_folder_name: null,
    total_files_in_nas: 0,
    pending_files_in_nas: 0,
    message: nasMessage,
  };
}

async function ready(documents: AnagraficaDocument[]) {
  api.getUtenzeSubject.mockResolvedValue(subjectFixture(documents));
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText(nasMessage);
  await act(async () => {});
}

function documentRow(filename: string): HTMLElement {
  const row = screen.getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!row) throw new Error(`Missing document row for ${filename}`);
  return row;
}

function rowGrid(filename: string): HTMLElement {
  return documentRow(filename).children[0] as HTMLElement;
}

function childTags(element: Element): string[] {
  return Array.from(element.children).map((child) => child.tagName);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-h05?embedded=1");
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue(nasStatus());
  api.sendPresenceHeartbeat.mockResolvedValue({ ok: true, last_seen_at: timestamp });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("H05 associated document row: file summary", () => {
  test("renders filename, NAS path and the optional formula line", async () => {
    await ready([
      documentFixture({ id: "doc-formula", filename: "formula-h05.pdf", nas_path: "/archive/H/formula-h05.pdf", smart_reason: "regola H05" }),
      documentFixture({ id: "doc-plain", filename: "plain-h05.pdf", nas_path: "/archive/H/plain-h05.pdf" }),
    ]);

    const withFormula = rowGrid("formula-h05.pdf").children[0] as HTMLElement;
    expect(withFormula.tagName).toBe("DIV");
    expect(withFormula.className).toBe("");
    expect(childTags(withFormula)).toEqual(["P", "P", "P"]);
    expect(withFormula.children[0]).toHaveClass("text-sm", "font-medium", "text-gray-900");
    expect(withFormula.children[0]).toHaveTextContent("formula-h05.pdf");
    expect(withFormula.children[1].className).toBe("mt-1 break-all text-xs text-gray-500");
    expect(withFormula.children[1]).toHaveTextContent("/archive/H/formula-h05.pdf");
    expect(withFormula.children[2].className).toBe("mt-1 text-xs text-gray-500");
    expect(withFormula.children[2].textContent).toBe("Formula: regola H05");

    const plain = rowGrid("plain-h05.pdf").children[0] as HTMLElement;
    expect(childTags(plain)).toEqual(["P", "P"]);
    expect(plain).not.toHaveTextContent("Formula:");
  });
});

describe("H05 associated document row: classification badges", () => {
  test("renders source, confidence and the three content badge variants", async () => {
    await ready([
      documentFixture({
        id: "doc-labelled",
        filename: "labelled-h05.pdf",
        classification_source: "smart",
        smart_confidence: 0.9,
        content_classification_status: "completed",
        content_category_label: "Ingiunzione H05",
      }),
      documentFixture({ id: "doc-pending", filename: "pending-h05.pdf", classification_source: "nas", smart_confidence: 0.7 }),
      documentFixture({ id: "doc-failed", filename: "failed-h05.pdf", smart_confidence: 0.2, content_classification_status: "failed" }),
    ]);

    const labelled = rowGrid("labelled-h05.pdf").children[2] as HTMLElement;
    expect(labelled.tagName).toBe("DIV");
    expect(labelled.className).toBe("flex flex-wrap items-center gap-2 text-xs text-gray-500");
    expect(childTags(labelled)).toEqual(["SPAN", "SPAN", "SPAN"]);
    expect(labelled.children[0].className).toBe("rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700");
    expect(labelled.children[0].textContent).toBe("smart");
    expect(labelled.children[1].className).toBe("rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700");
    expect(labelled.children[1].textContent).toBe("confidenza alta");
    expect(labelled.children[2].className).toBe("rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800");
    expect(labelled.children[2].textContent).toBe("contenuto: Ingiunzione H05");

    const pending = rowGrid("pending-h05.pdf").children[2] as HTMLElement;
    expect(pending.children[0].textContent).toBe("nas");
    expect(pending.children[1].textContent).toBe("confidenza media");
    expect(pending.children[2].className).toBe("rounded-full bg-gray-50 px-2.5 py-1 font-medium text-gray-500");
    expect(pending.children[2].textContent).toBe("contenuto: non analizzato");

    const failed = rowGrid("failed-h05.pdf").children[2] as HTMLElement;
    expect(failed.children[0].textContent).toBe("manual");
    expect(failed.children[1].textContent).toBe("confidenza bassa");
    expect(failed.children[2].className).toBe("rounded-full bg-gray-50 px-2.5 py-1 font-medium text-gray-500");
    expect(failed.children[2].textContent).toBe("contenuto: failed");
  });
});

describe("H05 associated document row: content notes", () => {
  test("omits the notes block without reason, excerpt or error", async () => {
    await ready([documentFixture({ id: "doc-empty", filename: "empty-h05.pdf" })]);

    const row = documentRow("empty-h05.pdf");
    expect(row.children).toHaveLength(1);
    expect(row).not.toHaveTextContent("Contenuto:");
    expect(row).not.toHaveTextContent("Estratto:");
    expect(row).not.toHaveTextContent("Nota:");
  });

  test("renders each note alone and all of them in order", async () => {
    await ready([
      documentFixture({ id: "doc-reason", filename: "reason-h05.pdf", content_reason: "motivo H05" }),
      documentFixture({ id: "doc-excerpt", filename: "excerpt-h05.pdf", content_excerpt: "estratto H05" }),
      documentFixture({ id: "doc-error", filename: "error-h05.pdf", content_classification_error: "errore H05" }),
      documentFixture({
        id: "doc-all",
        filename: "all-h05.pdf",
        content_reason: "motivo completo",
        content_excerpt: "estratto completo",
        content_classification_error: "errore completo",
      }),
    ]);

    const notesClassName = "mt-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600";

    const reasonRow = documentRow("reason-h05.pdf");
    expect(reasonRow.children).toHaveLength(2);
    const reason = reasonRow.children[1] as HTMLElement;
    expect(reason.tagName).toBe("DIV");
    expect(reason.className).toBe(notesClassName);
    expect(childTags(reason)).toEqual(["P"]);
    expect(reason.children[0].className).toBe("");
    expect(reason.children[0].textContent).toBe("Contenuto: motivo H05");

    const excerpt = documentRow("excerpt-h05.pdf").children[1] as HTMLElement;
    expect(excerpt.className).toBe(notesClassName);
    expect(childTags(excerpt)).toEqual(["P"]);
    expect(excerpt.children[0].className).toBe("mt-1 line-clamp-2");
    expect(excerpt.children[0].textContent).toBe("Estratto: estratto H05");

    const error = documentRow("error-h05.pdf").children[1] as HTMLElement;
    expect(error.className).toBe(notesClassName);
    expect(childTags(error)).toEqual(["P"]);
    expect(error.children[0].className).toBe("mt-1 text-amber-700");
    expect(error.children[0].textContent).toBe("Nota: errore H05");

    const all = documentRow("all-h05.pdf").children[1] as HTMLElement;
    expect(childTags(all)).toEqual(["P", "P", "P"]);
    expect(Array.from(all.children).map((child) => child.textContent)).toEqual([
      "Contenuto: motivo completo",
      "Estratto: estratto completo",
      "Nota: errore completo",
    ]);
  });
});
