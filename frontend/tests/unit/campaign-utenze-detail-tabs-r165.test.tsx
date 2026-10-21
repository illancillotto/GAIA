import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeSubjectDetailPage from "@/app/utenze/[id]/page";
import type { AnagraficaSubjectDetail } from "@/types/api";

// R165 characterization: the subject detail tab bar keeps its order, labels,
// plain button semantics and active/inactive class strings.

const api = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getStoredAccessToken: vi.fn(), getCurrentUser: vi.fn(), getMyPermissions: vi.fn(),
  getUtenzeSubject: vi.fn(), getUtenzeSubjectPaymentNotices: vi.fn(), getUtenzeSubjectNasImportStatus: vi.fn(),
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
}));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/layout/topbar", () => ({ Topbar: () => <header /> }));
vi.mock("@/components/anagrafica/AnprStatusCard", () => ({ AnprStatusCard: () => null }));
vi.mock("@/components/utenze/utenze-meter-readings-section", () => ({ UtenzeMeterReadingsSection: () => <p>Sezione letture</p> }));
vi.mock("@/components/utenze/utenze-payment-notices-section", () => ({ UtenzePaymentNoticesSection: () => <p>Sezione avvisi</p> }));
vi.mock("@/components/utenze/utenze-terreni-colture-section", () => ({ UtenzeTerreniColtureSection: () => <p>Sezione terreni</p> }));
vi.mock("@/components/utenze/utenze-domande-irrigue-section", () => ({ UtenzeDomandeIrrigueSection: () => <p>Sezione domande</p> }));

const ACTIVE = "rounded-xl bg-[#1D4E35] px-4 py-2 text-sm font-semibold text-white";
const INACTIVE = "rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 transition hover:bg-gray-100";
const LABELS = ["Scheda soggetto", "Letture contatori", "Avvisi di pagamento", "Terreni e colture", "Domande irrigue"];

const subjectFixture: AnagraficaSubjectDetail = {
  id: "subject-1", subject_type: "person", status: "active", source_system: "campaign-r165",
  source_external_id: null, source_name_raw: "Rossi Mario", nas_folder_path: null, nas_folder_letter: null,
  requires_review: false, imported_at: null, created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
  person: {
    subject_id: "subject-1", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
    anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null, comune_nascita: null,
    indirizzo: null, comune_residenza: null, cap: null, email: null, telefono: null, note: null,
    created_at: "2026-10-11T00:00:00Z", updated_at: "2026-10-11T00:00:00Z",
  },
  company: null, documents: [], audit_log: [], catasto_documents: [],
};

async function ready() {
  render(<UtenzeSubjectDetailPage />);
  await screen.findByText("R165 tabs NAS ready");
  await act(async () => {});
}
function tabButtons(): HTMLElement[] {
  const bar = screen.getByRole("button", { name: "Scheda soggetto" }).parentElement as HTMLElement;
  return Array.from(bar.children) as HTMLElement[];
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/utenze/subject-1");
  api.getStoredAccessToken.mockReturnValue("campaign-token");
  api.getCurrentUser.mockResolvedValue({ enabled_modules: ["utenze"], role: "viewer" });
  api.getMyPermissions.mockResolvedValue({ granted_keys: [] });
  api.getUtenzeSubject.mockResolvedValue(subjectFixture);
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);
  api.getUtenzeSubjectNasImportStatus.mockResolvedValue({
    can_import_from_nas: false, missing_in_nas: true, matched_folder_path: null,
    matched_folder_name: null, total_files_in_nas: 0, pending_files_in_nas: 0, message: "R165 tabs NAS ready",
  });
});
afterEach(() => {
  cleanup();
});

describe("Utenze subject detail tab bar (R165 characterization)", () => {
  test("renders the five tabs in order as plain buttons with the scheda tab active", async () => {
    await ready();
    const buttons = tabButtons();

    expect(buttons.map((button) => button.textContent)).toEqual(LABELS);
    expect(buttons.map((button) => button.tagName)).toEqual(["BUTTON", "BUTTON", "BUTTON", "BUTTON", "BUTTON"]);
    expect(buttons.map((button) => button.getAttribute("type"))).toEqual(["button", "button", "button", "button", "button"]);
    expect(buttons.map((button) => button.getAttribute("role"))).toEqual([null, null, null, null, null]);
    expect(buttons.map((button) => button.className)).toEqual([ACTIVE, INACTIVE, INACTIVE, INACTIVE, INACTIVE]);
    expect(buttons[0].parentElement).toHaveClass("flex flex-wrap gap-2 rounded-2xl border border-[#d9e8df] bg-white p-2 shadow-sm");
  });

  test.each([
    [1, "Sezione letture"],
    [2, "Sezione avvisi"],
    [3, "Sezione terreni"],
    [4, "Sezione domande"],
  ])("clicking tab %i marks only that tab active and shows its section", async (index, sectionText) => {
    await ready();
    fireEvent.click(tabButtons()[index]);

    expect(await screen.findByText(sectionText)).toBeInTheDocument();
    expect(tabButtons().map((button) => button.className)).toEqual(
      LABELS.map((_, position) => (position === index ? ACTIVE : INACTIVE)),
    );

    fireEvent.click(tabButtons()[0]);
    expect(screen.queryByText(sectionText)).not.toBeInTheDocument();
    expect(tabButtons().map((button) => button.className)).toEqual([ACTIVE, INACTIVE, INACTIVE, INACTIVE, INACTIVE]);
  });
});
