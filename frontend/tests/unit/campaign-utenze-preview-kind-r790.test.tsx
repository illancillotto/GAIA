import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaDocument, AnagraficaSubjectDetail } from "@/types/api";

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), getCurrentUser: vi.fn(), getMyPermissions: vi.fn(),
  getUtenzeSubject: vi.fn(), getUtenzeSubjectPaymentNotices: vi.fn(),
  getUtenzeSubjectNasImportStatus: vi.fn(), downloadUtenzeDocumentBlob: vi.fn(),
  downloadCatastoDocumentBlob: vi.fn(), createElaborazioneRichiesta: vi.fn(),
  convertToHtml: vi.fn(), read: vi.fn(), sheetToJson: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "subject-1" }), useRouter: () => api.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: api.getStoredAccessToken, clearStoredAccessToken: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentUser: api.getCurrentUser, getMyPermissions: api.getMyPermissions,
  getUtenzeSubject: api.getUtenzeSubject, getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices,
  getUtenzeSubjectNasImportStatus: api.getUtenzeSubjectNasImportStatus,
  downloadUtenzeDocumentBlob: api.downloadUtenzeDocumentBlob,
  createElaborazioneRichiesta: api.createElaborazioneRichiesta,
}));
vi.mock("mammoth", () => ({ convertToHtml: api.convertToHtml }));
vi.mock("xlsx", () => ({ read: api.read, utils: { sheet_to_json: api.sheetToJson } }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/layout/topbar", () => ({ Topbar: () => <header /> }));
vi.mock("@/components/anagrafica/AnprStatusCard", () => ({ AnprStatusCard: () => null }));
vi.mock("@/components/utenze/utenze-meter-readings-section", () => ({ UtenzeMeterReadingsSection: () => null }));
vi.mock("@/components/utenze/utenze-payment-notices-section", () => ({ UtenzePaymentNoticesSection: () => null }));
vi.mock("@/components/utenze/utenze-terreni-colture-section", () => ({ UtenzeTerreniColtureSection: () => null }));
vi.mock("@/components/utenze/utenze-domande-irrigue-section", () => ({ UtenzeDomandeIrrigueSection: () => null }));

function documentFixture(overrides: Partial<AnagraficaDocument> = {}): AnagraficaDocument {
  return {
    id: "doc-A", filename: "report.PDF", relative_path: "report.PDF", nas_path: "/archive/report.PDF",
    extension: ".PDF", is_pdf: true, doc_type: "visura", classification_source: "archive",
    smart_category: "cadastral", smart_category_label: "Visure e catasto", smart_priority: 60,
    smart_confidence: 0.85, smart_reason: null, content_classification_status: "not_started",
    content_category: null, content_category_label: null, content_confidence: null, content_reason: null,
    content_excerpt: null, content_classification_source: null, content_classified_at: null,
    content_classification_error: null, warnings: [], ...overrides,
  };
}
function subjectFixture(documents: AnagraficaDocument[]): AnagraficaSubjectDetail {
  return {
    id: "subject-1", subject_type: "person", status: "active", source_system: "campaign-r790",
    source_external_id: null, source_name_raw: "Rossi Mario", nas_folder_path: null, nas_folder_letter: null,
    requires_review: false, imported_at: null, created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
    person: {
      subject_id: "subject-1", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
      anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
      last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null, comune_nascita: null,
      indirizzo: null, comune_residenza: null, cap: null, email: null, telefono: null, note: null,
      created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
    },
    company: null, documents, audit_log: [], catasto_documents: [],
  };
}

const body = vi.hoisted(() => ({ renders: [] as string[] }));
vi.mock("@/components/utenze/utenze-document-preview-body", () => ({
  UtenzeDocumentPreviewBody: (props: {
    kind: string; isLoading: boolean; url: string | null; error: string | null;
    html: string | null; sheets: { name: string }[]; text: string | null;
  }) => {
    const state = [
      props.kind, props.isLoading ? "loading" : "idle", props.url ?? "-", props.error ?? "-",
      props.html ?? "-", props.sheets.map((sheet) => sheet.name).join("|") || "-", props.text ?? "-",
    ].join(" ");
    if (body.renders.at(-1) !== state) body.renders.push(state);
    return <p>{state}</p>;
  },
}));

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
const url = { create: vi.fn<(blob: Blob) => string>(), revoke: vi.fn<(value: string) => void>() };
let events: string[] = [];
let urlSequence = 0;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => { resolve = yes; });
  return { promise, resolve };
}
async function ready(documents: AnagraficaDocument[]) {
  api.getUtenzeSubject.mockResolvedValue(subjectFixture(documents));
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("Preview R790 ready");
  await act(async () => {});
}
function open(filename: string) {
  const article = screen.getByText("Documenti associati").closest("article");
  if (!article) throw new Error("Missing document article");
  const control = within(article).getByText(filename).closest<HTMLElement>('[role="button"]');
  if (!control) throw new Error("Missing document row");
  fireEvent.click(within(control).getByRole("button", { name: "Preview" }));
}
function close() {
  fireEvent.click(within(screen.getByRole("dialog", { name: "Anteprima documento" })).getByRole("button", { name: "Chiudi" }));
}

const DOCS = [
  documentFixture({ id: "doc-docx", filename: "lettera.docx", extension: ".docx", is_pdf: false }),
  documentFixture({ id: "doc-xlsx", filename: "tabella.xlsx", extension: ".xlsx", is_pdf: false }),
  documentFixture({ id: "doc-text", filename: "nota.txt", extension: ".txt", is_pdf: false }),
  documentFixture({ id: "doc-pdf", filename: "report.PDF" }),
];
const IDLE = "download idle - - - - -";
const LOADING = "download loading - - - - -";
const URL_LOADING = "download loading blob:r790-1 - - - -";

beforeEach(() => {
  vi.resetAllMocks(); body.renders = []; events = []; urlSequence = 0;
  window.history.replaceState(null, "", "/utenze/subject-1");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: url.create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: url.revoke });
  url.create.mockImplementation(() => { const value = `blob:r790-${++urlSequence}`; events.push(`create:${value}`); return value; });
  url.revoke.mockImplementation((value) => { events.push(`revoke:${value}`); });
  api.getStoredAccessToken.mockReturnValue("campaign-token");
  api.getCurrentUser.mockResolvedValue({ enabled_modules: ["utenze"], role: "viewer" });
  api.getMyPermissions.mockResolvedValue({ granted_keys: [] });
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "Preview R790 ready",
  });
  api.downloadUtenzeDocumentBlob.mockImplementation(async (_token: string, id: string) => {
    events.push(`download:${id}`); return new Blob(["testo R790"]);
  });
  api.convertToHtml.mockImplementation(async () => { events.push("mammoth"); return { value: "<p>docx R790</p>", messages: [] }; });
  api.read.mockImplementation(() => { events.push("xlsx"); return { SheetNames: ["Foglio R790"], Sheets: { "Foglio R790": {} } }; });
  api.sheetToJson.mockReturnValue([["cella"]]);
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

// Each content branch commits its content, its kind and the end of loading together, after the URL is published.
describe("R790 preview kind of the content branches", () => {
  test.each([
    ["lettera.docx", "doc-docx", ["mammoth"], [URL_LOADING], "docx idle blob:r790-1 - <p>docx R790</p> - -"],
    ["tabella.xlsx", "doc-xlsx", ["xlsx"], [URL_LOADING], "spreadsheet idle blob:r790-1 - - Foglio R790 -"],
    ["nota.txt", "doc-text", [], [URL_LOADING], "text idle blob:r790-1 - - - testo R790"],
    ["report.PDF", "doc-pdf", [], [], "pdf idle blob:r790-1 - - - -"],
  ])("%s commits content, kind and end of loading in a single render", async (filename, id, adapters, between, loaded) => {
    await ready(DOCS);
    open(filename);
    await waitFor(() => expect(body.renders.at(-1)).toBe(loaded));
    expect(body.renders).toEqual([LOADING, ...between, loaded]);
    expect(events).toEqual([`download:${id}`, "create:blob:r790-1", ...adapters]);
  });

  test("switching between content kinds resets the previous content and revokes the previous URL", async () => {
    await ready(DOCS);
    const finals = [];
    for (const filename of ["lettera.docx", "tabella.xlsx", "nota.txt", "lettera.docx"]) {
      open(filename);
      await waitFor(() => expect(body.renders.at(-1)).not.toMatch(/loading/));
      finals.push(body.renders.at(-1));
      close();
    }
    expect(finals).toEqual([
      "docx idle blob:r790-1 - <p>docx R790</p> - -",
      "spreadsheet idle blob:r790-2 - - Foglio R790 -",
      "text idle blob:r790-3 - - - testo R790",
      "docx idle blob:r790-4 - <p>docx R790</p> - -",
    ]);
    expect(events.filter((event) => event.startsWith("revoke"))).toEqual([
      "revoke:blob:r790-1", "revoke:blob:r790-1", "revoke:blob:r790-2", "revoke:blob:r790-2",
      "revoke:blob:r790-3", "revoke:blob:r790-3", "revoke:blob:r790-4", "revoke:blob:r790-4",
    ]);
  });

  test.each([
    ["lettera.docx", "docx"], ["tabella.xlsx", "spreadsheet"], ["nota.txt", "text"],
  ])("late %s content after close keeps the dialog closed and the next preview starts clean", async (filename, kind) => {
    const gate = deferred<void>();
    const late = new Blob(["testo tardivo"]);
    vi.spyOn(late, "arrayBuffer").mockImplementation(async () => { await gate.promise; return new ArrayBuffer(1); });
    vi.spyOn(late, "text").mockImplementation(async () => { await gate.promise; return "testo tardivo"; });
    api.downloadUtenzeDocumentBlob.mockResolvedValueOnce(late);
    await ready(DOCS);
    open(filename);
    await waitFor(() => expect(body.renders.at(-1)).toBe(URL_LOADING));
    close();
    await act(async () => { gate.resolve(); });
    expect(events.filter((event) => event === "mammoth" || event === "xlsx")).toEqual(
      { docx: ["mammoth"], spreadsheet: ["xlsx"], text: [] }[kind],
    );
    expect(screen.queryByRole("dialog", { name: "Anteprima documento" })).not.toBeInTheDocument();
    body.renders = [];
    open("report.PDF");
    await waitFor(() => expect(body.renders.at(-1)).toBe("pdf idle blob:r790-2 - - - -"));
    expect(body.renders[0]).toBe(LOADING);
    expect(body.renders).not.toContain(IDLE);
  });
});
