import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaDocument, AnagraficaSubjectDetail, CurrentUser } from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), clearStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn<typeof import("@/lib/api").getCurrentUser>(),
  getMyPermissions: vi.fn<typeof import("@/lib/api").getMyPermissions>(),
  getUtenzeSubject: vi.fn<typeof import("@/lib/api").getUtenzeSubject>(),
  getUtenzeSubjectPaymentNotices: vi.fn<typeof import("@/lib/api").getUtenzeSubjectPaymentNotices>(),
  getUtenzeSubjectNasImportStatus: vi.fn<typeof import("@/lib/api").getUtenzeSubjectNasImportStatus>(),
  updateUtenzeDocument: vi.fn<typeof import("@/lib/api").updateUtenzeDocument>(),
  classifyUtenzeDocumentContent: vi.fn<typeof import("@/lib/api").classifyUtenzeDocumentContent>(),
  deleteUtenzeDocument: vi.fn<typeof import("@/lib/api").deleteUtenzeDocument>(),
  sendPresenceHeartbeat: vi.fn<typeof import("@/lib/api").sendPresenceHeartbeat>(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-r191" }), useRouter: () => api.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));
vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: api.getStoredAccessToken, clearStoredAccessToken: api.clearStoredAccessToken,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: api.getCurrentUser, getMyPermissions: api.getMyPermissions,
  getUtenzeSubject: api.getUtenzeSubject,
  getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: api.getUtenzeSubjectNasImportStatus,
  updateUtenzeDocument: api.updateUtenzeDocument,
  classifyUtenzeDocumentContent: api.classifyUtenzeDocumentContent,
  deleteUtenzeDocument: api.deleteUtenzeDocument,
  sendPresenceHeartbeat: api.sendPresenceHeartbeat,
}));

const token = "r191-collection-token";
const timestamp = "2026-10-15T09:00:00Z";

function userFixture(): CurrentUser {
  return {
    id: 191, username: "r191", email: "r191@example.invalid", role: "viewer", is_active: true,
    module_accessi: false, module_rete: false, module_inventario: false, module_catasto: false,
    module_utenze: true, module_operazioni: false, module_riordino: false,
    module_ruolo: false, module_presenze: false, enabled_modules: ["utenze"],
  };
}
function documentFixture(filename: string, overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: `r191-${filename}`, filename, relative_path: filename, nas_path: `/archive/${filename}`,
    extension: ".pdf", is_pdf: true, doc_type: "altro", classification_source: "manual",
    smart_category: "other", smart_category_label: "Altro da classificare", smart_priority: 10,
    smart_confidence: 0, smart_reason: null, content_classification_status: "not_started",
    content_category: null, content_category_label: null, content_confidence: null,
    content_reason: null, content_excerpt: null, content_classification_source: null,
    content_classified_at: null, content_classification_error: null, warnings: [], ...overrides,
  };
}
function subjectFixture(documents: AnagraficaDocument[]): AnagraficaSubjectDetail {
  return {
    id: "subject-r191", subject_type: "company", status: "active", source_system: "campaign-r191",
    source_external_id: null, source_name_raw: "Azienda R191", nas_folder_path: null,
    nas_folder_letter: null, requires_review: false, imported_at: null,
    created_at: timestamp, updated_at: timestamp, person: null,
    company: {
      subject_id: "subject-r191", ragione_sociale: "Azienda R191", partita_iva: "12345678901",
      codice_fiscale: null, forma_giuridica: null, sede_legale: null, comune_sede: null,
      cap: null, email_pec: null, telefono: null, note: null, created_at: timestamp, updated_at: timestamp,
    },
    documents, catasto_documents: [], audit_log: [],
  };
}
async function ready(documents: AnagraficaDocument[]) {
  api.getUtenzeSubject.mockResolvedValue(subjectFixture(documents));
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("R191 NAS pronto");
  await act(async () => {});
  expect(api.getUtenzeSubject).toHaveBeenCalledExactlyOnceWith(token, "subject-r191");
}
function collectionElement(): HTMLElement {
  const article = screen.getByRole("searchbox", { name: "Cerca documenti associati" }).closest("article");
  if (!(article instanceof HTMLElement)) throw new Error("Missing actual document collection article");
  return article;
}
function collection() { return within(collectionElement()); }
function visibleFilenames(): string[] {
  return collection().getAllByRole("button")
    .filter((button) => button.getAttribute("role") === "button")
    .map((row) => within(row).getByText(/^[^/]+\.pdf$/).textContent ?? "");
}
function search(query: string) {
  fireEvent.change(collection().getByRole("searchbox", { name: "Cerca documenti associati" }), { target: { value: query } });
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-r191?embedded=1");
  api.getStoredAccessToken.mockReturnValue(token);
  api.getCurrentUser.mockResolvedValue(userFixture());
  api.getMyPermissions.mockResolvedValue({ sections: [], granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "R191 NAS pronto",
  });
  api.sendPresenceHeartbeat.mockResolvedValue({ ok: true, last_seen_at: timestamp });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const searchableFieldOverrides: [string, Partial<AnagraficaDocument>][] = [
  ["filename", { filename: "Tok-Filename.pdf" }],
  ["nas_path", { nas_path: "/archive/tok-nas-path/x" }],
  ["doc_type", { doc_type: "tok-doc-type" }],
  ["classification_source", { classification_source: "tok-classification-source" }],
  ["smart_category", { smart_category: "tok-smart-category" }],
  ["smart_category_label", { smart_category_label: "Tok-Smart-Label" }],
  ["smart_reason", { smart_reason: "tok-smart-reason" }],
  ["content_category", { content_category: "tok-content-category" }],
  ["content_category_label", { content_category_label: "tok-content-label" }],
  ["content_reason", { content_reason: "tok-content-reason" }],
  ["content_excerpt", { content_excerpt: "tok-content-excerpt" }],
  ["content_classification_source", { content_classification_source: "tok-content-source" }],
];

function fieldDocuments(): AnagraficaDocument[] {
  return searchableFieldOverrides.map(([field, overrides], index) => documentFixture(`field-${index + 1}.pdf`, {
    nas_path: `/archive/field-${index + 1}.pdf`, ...overrides, id: `r191-${field}`,
  })).concat([
    documentFixture("hidden-1.pdf", { relative_path: "tok-relative-path", extension: ".tok-extension", warnings: ["tok-warning"] }),
  ]);
}

describe("R191 document search fields", () => {
  test.each([
    ["filename", "  TOK-FILENAME  ", "Tok-Filename.pdf"],
    ["nas_path", "TOK-NAS-PATH", "field-2.pdf"],
    ["doc_type", "tok-doc-type", "field-3.pdf"],
    ["classification_source", "Tok-Classification-Source", "field-4.pdf"],
    ["smart_category", "tok-smart-category", "field-5.pdf"],
    ["smart_category_label", "tok-smart-label", "field-6.pdf"],
    ["smart_reason", "TOK-SMART-REASON", "field-7.pdf"],
    ["content_category", "tok-content-category", "field-8.pdf"],
    ["content_category_label", "tok-content-label", "field-9.pdf"],
    ["content_reason", "tok-content-reason", "field-10.pdf"],
    ["content_excerpt", "tok-content-excerpt", "field-11.pdf"],
    ["content_classification_source", "tok-content-source", "field-12.pdf"],
  ])("search matches the %s field case-insensitively after trimming", async (_field, query, filename) => {
    await ready(fieldDocuments());
    search(query);
    await waitFor(() => expect(visibleFilenames()).toEqual([filename]));
    expect(collection().getByText("1 documenti su 13")).toBeVisible();
    expect(collection().getByRole("button", { name: "Tutti 1" })).toBeVisible();
    expect(collection().getByText("Filtro attivo su nome file, percorso, tipo, categoria e origine classificazione.")).toBeVisible();
  });

  test("relative path, extension and warnings are not searchable", async () => {
    await ready(fieldDocuments());
    for (const query of ["tok-relative-path", "tok-extension", "tok-warning"]) {
      search(query);
      expect(await collection().findByText("Nessun documento corrisponde al filtro impostato.")).toBeVisible();
      expect(collection().getByText("0 documenti su 13")).toBeVisible();
    }
  });

  test("a shared token keeps every match visible without collapse while searching", async () => {
    await ready(fieldDocuments());
    expect(visibleFilenames()).toHaveLength(5);
    search("tok-");
    await waitFor(() => expect(visibleFilenames()).toHaveLength(12));
    expect(collection().getByText("12 documenti su 13")).toBeVisible();
    expect(collection().queryByRole("button", { name: /Mostra altri|Mostra meno/ })).not.toBeInTheDocument();
  });
});
