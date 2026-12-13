import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeCollaboratoreDetailPage from "@/app/presenze/collaboratori/[id]/page";
import {
  currentMonthBounds,
  firstDetailPreview,
  formatAbsenceCause,
  formatContractKind,
  formatDetailEntries,
  formatHours,
  formatMonthRangeLabel,
  formatOperaiGroup,
  formatRequestDescription,
  formatStandardDailyMinutes,
  inferGaiaProfileCode,
  isAssignableGaiaTemplate,
  monthBoundsFromDate,
  operaiGroupBadgeVariant,
  recoveryBadgeLabel,
  requestBadgeLabel,
  sectionSummaryLabel,
  shiftMonthBounds,
  templateDisplayTitle,
  uniqueTemplateInazCodes,
} from "@/lib/presenze-collaboratore-detail-helpers";
import type { PresenzeCollaborator } from "@/types/api";

const navigationState = vi.hoisted(() => ({
  searchParams: "",
}));

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  listAllApplicationUsers: vi.fn(),
  listAllPresenzeCollaborators: vi.fn(),
  getPresenzeCollaboratorCalendar: vi.fn(),
  getPresenzeScheduleBootstrapPreview: vi.fn(),
  getPresenzeCollaboratorSummary: vi.fn(),
  listPresenzeScheduleTemplates: vi.fn(),
  listPresenzeCollaboratorScheduleAssignments: vi.fn(),
  mapPresenzeCollaboratorApplicationUser: vi.fn(),
  updatePresenzeCollaboratorContractProfile: vi.fn(),
  updatePresenzeDailyRecord: vi.fn(),
  createPresenzeCollaboratorScheduleAssignment: vi.fn(),
  deletePresenzeScheduleAssignment: vi.fn(),
  notifyPresenzeCollaboratorDetailUpdated: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.getCurrentUser,
  listAllApplicationUsers: mocks.listAllApplicationUsers,
  listAllPresenzeCollaborators: mocks.listAllPresenzeCollaborators,
  getPresenzeCollaboratorCalendar: mocks.getPresenzeCollaboratorCalendar,
  getPresenzeScheduleBootstrapPreview:
    mocks.getPresenzeScheduleBootstrapPreview,
  getPresenzeCollaboratorSummary: mocks.getPresenzeCollaboratorSummary,
  listPresenzeScheduleTemplates: mocks.listPresenzeScheduleTemplates,
  listPresenzeCollaboratorScheduleAssignments:
    mocks.listPresenzeCollaboratorScheduleAssignments,
  mapPresenzeCollaboratorApplicationUser:
    mocks.mapPresenzeCollaboratorApplicationUser,
  updatePresenzeCollaboratorContractProfile:
    mocks.updatePresenzeCollaboratorContractProfile,
  updatePresenzeDailyRecord: mocks.updatePresenzeDailyRecord,
  createPresenzeCollaboratorScheduleAssignment:
    mocks.createPresenzeCollaboratorScheduleAssignment,
  deletePresenzeScheduleAssignment: mocks.deletePresenzeScheduleAssignment,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
  }: {
    children: React.ReactNode;
    title: string;
  }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

function getTemplateSelect(): HTMLSelectElement {
  const section = screen
    .getByText("Profilo GAIA e template orari")
    .closest("article");
  const field = section
    ? within(section).getAllByRole("combobox").at(-1)
    : null;
  if (!(field instanceof HTMLSelectElement)) {
    throw new Error("Template select non trovato");
  }
  return field;
}

vi.mock("@/lib/presenze-collaborator-mapping", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/presenze-collaborator-mapping")
  >("@/lib/presenze-collaborator-mapping");
  return {
    ...actual,
    notifyPresenzeCollaboratorDetailUpdated:
      mocks.notifyPresenzeCollaboratorDetailUpdated,
  };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "collab-1" }),
  useSearchParams: () => new URLSearchParams(navigationState.searchParams),
}));

function createCollaborator(overrides: Partial<PresenzeCollaborator> = {}): PresenzeCollaborator {
  return {
    id: "collab-1",
    owner_user_id: 1,
    application_user_id: null,
    kint: "10159",
    kkint: "{demo}",
    employee_code: "1854",
    company_code: "53",
    company_label: "53 - CBO",
    name: "AMADU SALVATORE",
    birth_date: "1967-02-26",
    contract_kind: "operaio",
    operai_group: null,
    standard_daily_minutes: 420,
    is_active: true,
    last_seen_at: "2026-06-04T09:00:00Z",
    created_at: "2026-06-04T09:00:00Z",
    updated_at: "2026-06-04T09:00:00Z",
    ...overrides,
  };
}

function createDailyRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "rec-1",
    collaborator_id: "collab-1",
    owner_user_id: 1,
    application_user_id: null,
    work_date: "2026-06-08",
    schedule_code: "OPE0714",
    teo_minutes: 420,
    ordinary_minutes: 420,
    absence_minutes: 0,
    justified_minutes: 0,
    maggiorazione_minutes: 0,
    mpe_minutes: 0,
    straordinario_minutes: 0,
    km_value: null,
    trasferta_minutes: null,
    trasferta_montano: false,
    reperibilita_unit: "none",
    reperibilita_quantity: null,
    override_straordinario_minutes: null,
    override_mpe_minutes: null,
    manual_note: null,
    request_type: null,
    request_description: null,
    request_status: null,
    request_authorized_by: null,
    resolved_absence_cause: null,
    validation_status: "pending",
    validated_by_user_id: null,
    validated_at: null,
    validation_note: null,
    effective_straordinario_minutes: 0,
    effective_mpe_minutes: 0,
    effective_extra_minutes: 0,
    operational_status: "ok",
    operational_formula_code: null,
    operational_expected_minutes: 420,
    operational_worked_minutes: 420,
    operational_missing_minutes: 0,
    operational_mpe_minutes: 0,
    operational_notes: [],
    night_minutes: 0,
    festive_minutes: 0,
    festive_night_minutes: 0,
    ordinary_night_minutes: 0,
    overtime_day_minutes: 0,
    overtime_night_minutes: 0,
    overtime_festive_minutes: 0,
    overtime_festive_night_minutes: 0,
    shift_festive_day_minutes: 0,
    shift_night_minutes: 0,
    shift_festive_night_minutes: 0,
    monthly_night_shift_count: 0,
    ordinary_night_bonus_threshold_met: false,
    ordinary_night_bonus_rate: null,
    stato: "Validata",
    evidenze: null,
    raw_weekday: "Domenica",
    detail_title: null,
    detail_status: "Validata",
    detail_programmed_schedule: "OPE0714",
    detail_effective_schedule: null,
    detail_time_slots: "05:30-12:30",
    detail_schedule_type: "Operaio",
    detail_theoretical_hours: "7:00",
    detail_absence_hours: "0:00",
    detail_day_summary: {},
    detail_day_totals: {},
    detail_requests: [],
    detail_anomalies: [],
    detail_punch_rows: [],
    detail_text: null,
    detail_error: null,
    special_day: false,
    holiday_kind: null,
    grants_recovery_day: false,
    recovery_day_credit: 0,
    uses_recovery_day: false,
    recovery_day_debit: 0,
    recovery_day_balance_delta: 0,
    raw_payload_json: null,
    source_job_id: null,
    created_at: "2026-06-04T09:00:00Z",
    updated_at: "2026-06-04T09:00:00Z",
    punches: [],
    ...overrides,
  };
}

describe("Presenze collaborator detail helpers", () => {
  test("formats date bounds and labels", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-06T10:00:00Z"));

    expect(currentMonthBounds()).toEqual({
      start: "2026-07-01",
      end: "2026-07-31",
    });
    expect(monthBoundsFromDate("2026-02-10")).toEqual({
      start: "2026-02-01",
      end: "2026-02-28",
    });
    expect(shiftMonthBounds("2026-01-15", -1)).toEqual({
      start: "2025-12-01",
      end: "2025-12-31",
    });
    expect(formatMonthRangeLabel("2026-07-01")).toMatch(/luglio 2026/i);
  });

  test("formats collaborator values and contract metadata", () => {
    expect(formatHours(null)).toBe("—");
    expect(formatHours(90)).toBe("1.50 h");
    expect(formatStandardDailyMinutes(null)).toBe("—");
    expect(formatStandardDailyMinutes(420)).toBe("7:00");
    expect(formatContractKind(undefined)).toBe("—");
    expect(formatContractKind("quadro")).toBe("Quadro");
    expect(formatContractKind("dirigente" as never)).toBe("dirigente");
    expect(formatOperaiGroup("agrario")).toBe("Agrario");
    expect(formatOperaiGroup("catasto_magazzino")).toBe("Catasto / magazzino");
    expect(formatOperaiGroup(null)).toBe("Non impostato");
    expect(operaiGroupBadgeVariant("agrario")).toBe("success");
    expect(operaiGroupBadgeVariant("catasto_magazzino")).toBe("info");
    expect(operaiGroupBadgeVariant(null)).toBe("neutral");
    expect(
      inferGaiaProfileCode(createCollaborator({ operai_group: "agrario" })),
    ).toBe("GAIA_OPERAI");
    expect(
      inferGaiaProfileCode(createCollaborator({ contract_kind: "impiegato" })),
    ).toBe("GAIA_IMPIEGATI");
    expect(
      inferGaiaProfileCode(createCollaborator({ contract_kind: null })),
    ).toBe("");
    expect(
      inferGaiaProfileCode(
        createCollaborator({ contract_kind: "dirigente" as never }),
      ),
    ).toBe("");
  });

  test("formats request and anomaly helper values", () => {
    expect(formatAbsenceCause(undefined)).toBe("—");
    expect(formatAbsenceCause("assenza_da_giustificare")).toBe(
      "Assenza da giustificare",
    );
    expect(formatAbsenceCause("permesso_speciale")).toBe("permesso speciale");
    expect(formatRequestDescription(undefined)).toBe("—");
    expect(formatRequestDescription("Richiesta - Permesso breve")).toBe(
      "Permesso breve",
    );
    expect(formatRequestDescription("Richiesta -   ")).toBe("Richiesta -   ");
    expect(formatRequestDescription("Permesso breve")).toBe("Permesso breve");
    expect(formatDetailEntries({ Uno: "1", Due: "2" })).toEqual([
      ["Uno", "1"],
      ["Due", "2"],
    ]);
    expect(firstDetailPreview([{ A: " " }, { B: "prima preview" }])).toBe(
      "prima preview",
    );
    expect(firstDetailPreview([{ A: " " }])).toBeNull();
    expect(sectionSummaryLabel("Richieste")).toBe("Richieste");
    expect(
      sectionSummaryLabel("Richieste", {
        count: 1,
        preview: "Permesso",
        status: "errore",
      }),
    ).toBe("Richieste (errore · Permesso · 1 voce)");
  });

  test("handles schedule templates and badges", () => {
    const assignmentTemplate = {
      id: 10,
      code: "OPE0714_1E3SAB",
      label: " Operai 07:00-14:00 ",
      company_code: "53",
      is_active: true,
      valid_from: null,
      valid_to: null,
      notes: null,
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
      rules: [
        { ordinary_label: "OPE0714" },
        { ordinary_label: " OPE0714 " },
        { ordinary_label: "OSAB5.3_12.3" },
      ],
    };

    expect(uniqueTemplateInazCodes(assignmentTemplate as never)).toEqual([
      "OPE0714",
      "OSAB5.3_12.3",
    ]);
    expect(
      uniqueTemplateInazCodes({ ...assignmentTemplate, rules: undefined } as never),
    ).toEqual([]);
    expect(uniqueTemplateInazCodes(null)).toEqual([]);
    expect(templateDisplayTitle(assignmentTemplate as never)).toBe(
      "Operai 07:00-14:00",
    );
    expect(
      templateDisplayTitle({
        id: 15,
        code: "",
        label: " ",
      } as never),
    ).toBe("Template #15");
    expect(templateDisplayTitle(null)).toBe("Template non disponibile");
    expect(
      isAssignableGaiaTemplate({
        id: 1,
        code: " OP_5.3_12.3 ",
        label: "",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "",
        updated_at: "",
        rules: [],
      }),
    ).toBe(false);
  });

  test("builds request and recovery badges from a daily record", () => {
    expect(
      requestBadgeLabel(
        createDailyRecord({ resolved_absence_cause: "ferie" }) as never,
      ),
    ).toBe("Ferie");
    expect(
      requestBadgeLabel(
        createDailyRecord({
          resolved_absence_cause: null,
          request_description: "Richiesta - Permesso ordinario",
        }) as never,
      ),
    ).toBe("Permesso ordinario");
    expect(requestBadgeLabel(createDailyRecord() as never)).toBeNull();
    expect(
      recoveryBadgeLabel(
        createDailyRecord({
          grants_recovery_day: true,
          recovery_day_credit: 1,
        }) as never,
      ),
    ).toBe("Recupero +1");
    expect(
      recoveryBadgeLabel(
        createDailyRecord({
          uses_recovery_day: true,
          recovery_day_debit: 1,
        }) as never,
      ),
    ).toBe("Recupero -1");
    expect(
      recoveryBadgeLabel(
        createDailyRecord({ holiday_kind: "ordinary" }) as never,
      ),
    ).toBe("Festivita ordinaria");
    expect(
      recoveryBadgeLabel(
        createDailyRecord({ holiday_kind: "working_override" }) as never,
      ),
    ).toBe("Override lavorativo");
    expect(recoveryBadgeLabel(createDailyRecord() as never)).toBeNull();
  });
});

describe("Presenze collaborator detail", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    navigationState.searchParams = "";
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getCurrentUser.mockResolvedValue({
      id: 1,
      username: "admin",
      email: "admin@example.local",
      full_name: "Admin User",
      office_location: null,
      phone_extension: null,
      role: "admin",
      is_active: true,
      module_accessi: true,
      module_rete: false,
      module_inventario: false,
      module_catasto: false,
      module_utenze: false,
      module_operazioni: false,
      module_riordino: false,
      module_ruolo: false,
      module_presenze: true,
      enabled_modules: ["accessi", "presenze"],
    });
    mocks.listAllApplicationUsers.mockResolvedValue([
      {
        id: 6,
        username: "amadu.salvatore",
        email: "salvatoremda26@gmail.com",
        full_name: null,
        office_location: null,
        phone_extension: null,
        role: "viewer",
        is_active: true,
        module_accessi: true,
        module_rete: false,
        module_inventario: false,
        module_catasto: false,
        module_utenze: false,
        module_operazioni: false,
        module_riordino: false,
        module_ruolo: false,
        module_presenze: false,
        enabled_modules: ["accessi"],
        created_at: "2026-06-04T00:00:00Z",
        updated_at: "2026-06-04T00:00:00Z",
      },
      {
        id: 7,
        username: "mrossi",
        email: "mrossi@example.local",
        full_name: "Mario Rossi",
        office_location: null,
        phone_extension: null,
        role: "viewer",
        is_active: true,
        module_accessi: true,
        module_rete: false,
        module_inventario: false,
        module_catasto: false,
        module_utenze: false,
        module_operazioni: false,
        module_riordino: false,
        module_ruolo: false,
        module_presenze: false,
        enabled_modules: ["accessi"],
        created_at: "2026-06-04T00:00:00Z",
        updated_at: "2026-06-04T00:00:00Z",
      },
    ]);
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: "operaio",
        operai_group: null,
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: "operaio",
        operai_group: null,
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
      items: [],
    });
    mocks.getPresenzeCollaboratorSummary.mockResolvedValue({
      collaborator: { id: "collab-1" },
      items: [],
    });
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue({
      detected_collaborators_total: 1,
      collaborators_with_suggestion_total: 1,
      collaborators_without_assignment_total: 1,
      profiles: [
        {
          profile_code: "GAIA_OPERAI",
          profile_label: "Profilo Operai",
          description: "Profilo operai",
          default_template_code: "OPE0714_1E3SAB",
          template_codes: [
            "OPE0714_1E3SAB",
            "OPE0736_STD",
            "OP_5.3_12.3",
            "OSAB5.3_12.3",
          ],
          assignable_template_codes: ["OPE0714_1E3SAB", "OPE0736_STD"],
          inherited_template_codes: ["OP_5.3_12.3", "OSAB5.3_12.3"],
          rule_summaries: ["Feriale 7h"],
          active: true,
        },
        {
          profile_code: "GAIA_IMPIEGATI",
          profile_label: "Profilo Impiegati",
          description: "Profilo impiegati",
          default_template_code: "IMP1_STD",
          template_codes: ["IMP1_STD", "IMP1_RIENTRO"],
          assignable_template_codes: ["IMP1_STD", "IMP1_RIENTRO"],
          inherited_template_codes: [],
          rule_summaries: ["Flessibile IMP1"],
          active: true,
        },
      ],
      presets: [],
      collaborator_suggestions: [
        {
          collaborator_id: "collab-1",
          employee_code: "1854",
          collaborator_name: "AMADU SALVATORE",
          company_code: "53",
          dominant_schedule_code: "OPE0714",
          schedule_codes: ["OPE0714", "OPESAB"],
          assigned_template_code: null,
          suggested_template_code: "OPE0714_1E3SAB",
          suggested_template_label: "Operai 07:00-14:00 con 1° e 3° sabato",
          suggestion_confidence: "high",
          suggestion_reason:
            "Template operaio compatibile con i codici rilevati.",
          already_assigned: false,
          configuration_status: "unassigned",
          configuration_notes: [],
        },
      ],
    });
    mocks.listPresenzeScheduleTemplates.mockResolvedValue([
      {
        id: 10,
        code: "OPE0714_1E3SAB",
        label: "Operai 07:00-14:00 con 1° e 3° sabato",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      },
      {
        id: 12,
        code: "IMP1_STD",
        label: "Impiegati flessibile 07:35-14:00",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      },
      {
        id: 11,
        code: "OP_5.3_12.3",
        label: "Operai 05:30-12:30",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      },
    ]);
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([]);
    mocks.mapPresenzeCollaboratorApplicationUser.mockResolvedValue({
      id: "collab-1",
      owner_user_id: 1,
      application_user_id: 6,
      kint: "10159",
      kkint: "{demo}",
      employee_code: "1854",
      company_code: "53",
      company_label: "53 - CBO",
      name: "AMADU SALVATORE",
      birth_date: "1967-02-26",
      contract_kind: "operaio",
      operai_group: null,
      standard_daily_minutes: 420,
      is_active: true,
      last_seen_at: "2026-06-04T09:00:00Z",
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
    });
    mocks.updatePresenzeCollaboratorContractProfile.mockResolvedValue({
      id: "collab-1",
      owner_user_id: 1,
      application_user_id: null,
      kint: "10159",
      kkint: "{demo}",
      employee_code: "1854",
      company_code: "53",
      company_label: "53 - CBO",
      name: "AMADU SALVATORE",
      birth_date: "1967-02-26",
      contract_kind: "operaio",
      operai_group: "agrario",
      standard_daily_minutes: 420,
      is_active: true,
      last_seen_at: "2026-06-04T09:00:00Z",
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
    });
  });

  test("preselects suggested GAIA mapping and saves it", async () => {
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      createCollaborator(),
      createCollaborator({
        id: "collab-2",
        employee_code: "9999",
        name: "ALTRO COLLABORATORE",
      }),
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText(/Suggerito: amadu.salvatore \(alta\)/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Profilo contrattuale").length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("Operaio").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Standard giornaliero").length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("7:00").length).toBeGreaterThan(0);
    const mappingSection = screen
      .getByText("Mapping GAIA -> Presenze")
      .closest("article");
    expect(mappingSection).not.toBeNull();
    const select = within(mappingSection as HTMLElement).getByRole("combobox");

    await waitFor(() => {
      expect(select).toHaveValue("6");
    });

    fireEvent.click(screen.getByText("Salva collegamento"));

    await waitFor(() => {
      expect(mocks.mapPresenzeCollaboratorApplicationUser).toHaveBeenCalledWith(
        "token",
        "collab-1",
        6,
      );
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      /Mapping GAIA salvato correttamente/i,
    );
  });

  test("shows medium confidence for partial GAIA user matches", async () => {
    mocks.listAllApplicationUsers.mockResolvedValue([
      {
        id: 6,
        username: "utente.parziale",
        email: "utente.parziale@example.local",
        full_name: "SALVATORE AMADU",
        office_location: null,
        phone_extension: null,
        role: "viewer",
        is_active: true,
        module_accessi: true,
        module_rete: false,
        module_inventario: false,
        module_catasto: false,
        module_utenze: false,
        module_operazioni: false,
        module_riordino: false,
        module_ruolo: false,
        module_presenze: false,
        enabled_modules: ["accessi"],
        created_at: "2026-06-04T00:00:00Z",
        updated_at: "2026-06-04T00:00:00Z",
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText(/Suggerito: SALVATORE AMADU \(media\)/i),
    ).toBeInTheDocument();
  });

  test("allows admins to update operai group from the GAIA profile panel", async () => {
    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Profilo GAIA")).toHaveValue("GAIA_OPERAI");
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "agrario" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.updatePresenzeCollaboratorContractProfile,
      ).toHaveBeenCalledWith("token", "collab-1", {
        contract_kind: "operaio",
        operai_group: "agrario",
        standard_daily_minutes: 420,
      });
    });
  });

  test("auto-loads the selected GAIA template when saving the GAIA profile", async () => {
    mocks.createPresenzeCollaboratorScheduleAssignment.mockResolvedValue({
      id: 99,
      collaborator_id: "collab-1",
      template_id: 10,
      valid_from: null,
      valid_to: null,
      notes: "Auto-caricato dal profilo GAIA_OPERAI",
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
      template: {
        id: 10,
        code: "OPE0714_1E3SAB",
        label: "Operai 07:00-14:00 con 1° e 3° sabato",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      },
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(getTemplateSelect()).toHaveValue("10");
    });
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "agrario" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.createPresenzeCollaboratorScheduleAssignment,
      ).toHaveBeenCalledWith("token", "collab-1", {
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "Auto-caricato dal profilo GAIA_OPERAI",
      });
    });
  });

  test("shows the operai group badge in the contract summary", async () => {
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: "operaio",
        operai_group: "agrario",
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: "operaio",
        operai_group: "agrario",
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
      items: [],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findAllByText("Agrario")).not.toHaveLength(0);
  });

  test("shows GAIA template first and exposes included INAZ codes on demand", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "Bootstrap automatico",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [
            {
              id: 1,
              template_id: 10,
              label: "Lun-Ven 07:00-14:00",
              weekday: 0,
              recurrence_kind: "weekly",
              week_of_month: null,
              interval_weeks: null,
              anchor_date: null,
              start_time: "07:00:00",
              end_time: "14:00:00",
              season_start_month: null,
              season_start_day: null,
              season_end_month: null,
              season_end_day: null,
              applies_on_holiday: false,
              ordinary_label: "OPE0714",
              sort_order: 0,
              created_at: "2026-06-04T09:00:00Z",
              updated_at: "2026-06-04T09:00:00Z",
            },
            {
              id: 2,
              template_id: 10,
              label: "Sabato",
              weekday: 5,
              recurrence_kind: "first_weekday_of_month",
              week_of_month: null,
              interval_weeks: null,
              anchor_date: null,
              start_time: "05:30:00",
              end_time: "12:30:00",
              season_start_month: 6,
              season_start_day: 1,
              season_end_month: 9,
              season_end_day: 30,
              applies_on_holiday: false,
              ordinary_label: "OSAB5.3_12.3",
              sort_order: 10,
              created_at: "2026-06-04T09:00:00Z",
              updated_at: "2026-06-04T09:00:00Z",
            },
          ],
        },
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Operai 07:00-14:00 con 1° e 3° sabato"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Template GAIA OPE0714_1E3SAB/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Codici INAZ inclusi nel template GAIA"));
    expect(await screen.findByText("OPE0714")).toBeInTheDocument();
    expect(screen.getByText("OSAB5.3_12.3")).toBeInTheDocument();
  });

  test("deletes a schedule assignment from the detail panel", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "Bootstrap automatico",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Operai 07:00-14:00 con 1° e 3° sabato"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));

    await waitFor(() => {
      expect(mocks.deletePresenzeScheduleAssignment).toHaveBeenCalledWith(
        "token",
        1,
      );
    });
    await waitFor(() => {
      expect(
        screen.queryByText("Operai 07:00-14:00 con 1° e 3° sabato"),
      ).not.toBeInTheDocument();
    });
  });

  test("creates a schedule assignment from the detail panel", async () => {
    mocks.createPresenzeCollaboratorScheduleAssignment.mockResolvedValue({
      id: 88,
      collaborator_id: "collab-1",
      template_id: 12,
      valid_from: null,
      valid_to: null,
      notes: null,
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
      template: {
        id: 12,
        code: "IMP1_STD",
        label: "Impiegati flessibile 07:35-14:00",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      },
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_IMPIEGATI" },
    });
    fireEvent.change(getTemplateSelect(), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi" }));

    await waitFor(() => {
      expect(
        mocks.createPresenzeCollaboratorScheduleAssignment,
      ).toHaveBeenCalledWith("token", "collab-1", {
        template_id: 12,
        valid_from: null,
        valid_to: null,
        notes: null,
      });
    });
    expect(
      await screen.findByText("Impiegati flessibile 07:35-14:00"),
    ).toBeInTheDocument();
  });

  test("hides technical INAZ templates from the assignment dropdown", async () => {
    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    const templateSelect = getTemplateSelect();
    expect(
      within(templateSelect).getByRole("option", {
        name: /OPE0714_1E3SAB.*predefinito/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(templateSelect).queryByRole("option", { name: /OP_5.3_12.3/i }),
    ).not.toBeInTheDocument();
  });

  test("preselects the suggested GAIA template for the collaborator", async () => {
    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    expect(screen.getByText("Template guida del profilo")).toBeInTheDocument();
    expect(screen.getAllByText(/Predefinito/i).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/OPE0714_1E3SAB · Operai 07:00-14:00 con 1° e 3° sabato/i)
        .length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Varianti assegnabili/i)).toBeInTheDocument();
    expect(screen.getByText(/OPE0714_1E3SAB, OPE0736_STD/i)).toBeInTheDocument();
    expect(screen.getByText(/Ereditati da INAZ/i)).toBeInTheDocument();
    expect(screen.getByText(/OP_5.3_12.3, OSAB5.3_12.3/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(getTemplateSelect()).toHaveValue("10");
    });
    expect(
      screen.getByText("Template predefinito del profilo GAIA selezionato."),
    ).toBeInTheDocument();
  });

  test("renders GAIA profile and assignment fallbacks", async () => {
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue({
      detected_collaborators_total: 1,
      collaborators_with_suggestion_total: 0,
      collaborators_without_assignment_total: 1,
      profiles: [
        {
          profile_code: "GAIA_OPERAI",
          profile_label: "Profilo Operai",
          description: "Profilo operai senza template predefinito",
          default_template_code: null,
          template_codes: ["BASE1", "BASE2"],
          assignable_template_codes: [],
          inherited_template_codes: [],
          rule_summaries: [],
          active: true,
        },
      ],
      presets: [],
      collaborator_suggestions: [],
    });
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 77,
        collaborator_id: "collab-1",
        template_id: 99,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: null,
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    expect(screen.getByText("n/d")).toBeInTheDocument();
    expect(screen.getByText("BASE1, BASE2")).toBeInTheDocument();
    expect(screen.getByText("Template non disponibile")).toBeInTheDocument();
    expect(screen.getByText(/Template GAIA #99/i)).toBeInTheDocument();
  });

  test("omits the suggested mapping when no GAIA user reaches the confidence threshold", async () => {
    mocks.listAllApplicationUsers.mockResolvedValue([
      {
        id: 99,
        username: "x",
        email: "x@example.local",
        full_name: "Utente scollegato",
        office_location: null,
        phone_extension: null,
        role: "viewer",
        is_active: true,
        module_accessi: true,
        module_rete: false,
        module_inventario: false,
        module_catasto: false,
        module_utenze: false,
        module_operazioni: false,
        module_riordino: false,
        module_ruolo: false,
        module_presenze: false,
        enabled_modules: ["accessi"],
        created_at: "2026-06-04T00:00:00Z",
        updated_at: "2026-06-04T00:00:00Z",
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText("Mapping GAIA -> Presenze")).toBeInTheDocument();
    expect(screen.queryByText(/Suggerito:/i)).not.toBeInTheDocument();
  });

  test("loads the summary tab, navigates months, and shows empty-state messages", async () => {
    const currentBounds = currentMonthBounds();
    const currentMonthLabel = formatMonthRangeLabel(currentBounds.start);
    const previousBounds = shiftMonthBounds(currentBounds.start, -1);

    mocks.getPresenzeCollaboratorSummary.mockResolvedValue({
      collaborator: { id: "collab-1" },
      items: [
        {
          id: "sum-1",
          collaborator_id: "collab-1",
          event_code: "FER",
          description: "Ferie residue",
          valid_from: "2026-06-01",
          valid_to: "2026-06-30",
          spettante_minutes: 480,
          fruito_minutes: 120,
          saldo_minutes: 360,
          raw_payload_json: null,
          source_job_id: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
        },
      ],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText(new RegExp(currentMonthLabel, "i"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /precedente/i }));
    await waitFor(() => {
      expect(mocks.getPresenzeCollaboratorCalendar).toHaveBeenLastCalledWith(
        "token",
        "collab-1",
        previousBounds.start,
        previousBounds.end,
      );
    });
    fireEvent.click(screen.getByRole("button", { name: /successivo/i }));
    fireEvent.click(screen.getByRole("button", { name: /mese corrente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo eventi" }));

    expect(await screen.findByText("Ferie residue")).toBeInTheDocument();
    expect(screen.getByText(/Saldo 6.00 h/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cartellino" }));
    expect(
      await screen.findByText("Nessuna giornaliera nel periodo selezionato."),
    ).toBeInTheDocument();
  });

  test("renders fallback states for partial day details and saves daily overrides", async () => {
    const updatedRecord = createDailyRecord({
      id: "rec-1",
      km_value: 18,
      trasferta_minutes: 30,
      trasferta_montano: true,
      reperibilita_unit: "days",
      reperibilita_quantity: 1,
      override_straordinario_minutes: 45,
      override_mpe_minutes: 15,
      manual_note: "Verificato",
      effective_extra_minutes: 60,
      grants_recovery_day: true,
      recovery_day_credit: 1,
      uses_recovery_day: true,
      recovery_day_debit: 1,
    });
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({
          id: "rec-1",
          detail_day_summary: {},
          detail_day_totals: { Ordinarie: "7:00" },
          detail_requests: [],
          detail_anomalies: [{ Tipo: "Anomalia badge" }],
          special_day: true,
          holiday_kind: "working_override",
          grants_recovery_day: true,
          recovery_day_credit: 1,
          uses_recovery_day: true,
          recovery_day_debit: 1,
          punches: [
            { id: "p1", sequence: 1, entry_time: "05:30", exit_time: "12:30" },
          ],
          evidenze: "Timbratura corretta",
          effective_extra_minutes: 60,
        }),
      ],
    });
    mocks.updatePresenzeDailyRecord.mockResolvedValue(updatedRecord);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Totali giornata (1 voce)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Anomalie (Anomalia badge · 1 voce)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Timbratura 1: 05:30 / 12:30")).toBeInTheDocument();
    expect(
      screen.getByText("Evidenze: Timbratura corretta"),
    ).toBeInTheDocument();
    expect(screen.getByText("Giorno speciale")).toBeInTheDocument();
    expect(screen.getByText(/Recupero \+1/)).toBeInTheDocument();

    const kmInput = screen.getByLabelText("KM");
    fireEvent.change(kmInput, { target: { value: "18" } });
    fireEvent.change(screen.getByPlaceholderText("Minuti"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByLabelText("Comune montano"));
    fireEvent.click(
      screen.getByLabelText("Segna reperibilita per l'intera giornata"),
    );
    fireEvent.change(screen.getByLabelText("Straordinario override"), {
      target: { value: "45" },
    });
    fireEvent.change(screen.getByLabelText("MPE override"), {
      target: { value: "15" },
    });
    fireEvent.change(screen.getAllByLabelText("Note").at(-1) as HTMLElement, {
      target: { value: "Verificato" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));

    await waitFor(() => {
      expect(mocks.updatePresenzeDailyRecord).toHaveBeenCalledWith(
        "token",
        "rec-1",
        {
          km_value: 18,
          trasferta_minutes: 30,
          trasferta_montano: true,
          reperibilita_unit: "days",
          reperibilita_quantity: 1,
          override_straordinario_minutes: 45,
          override_mpe_minutes: 15,
          manual_note: "Verificato",
        },
      );
    });
  });

  test("handles embedded notifications and mapping save edge cases", async () => {
    navigationState.searchParams = "embedded=1";
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      createCollaborator({ application_user_id: 6 }),
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator({ application_user_id: 6 }),
      items: [],
    });
    mocks.mapPresenzeCollaboratorApplicationUser.mockResolvedValue(
      createCollaborator({ application_user_id: null }),
    );

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salva collegamento" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Mapping già salvato.",
    );

    const mappingSection = screen
      .getByText("Mapping GAIA -> Presenze")
      .closest("article") as HTMLElement;
    fireEvent.change(within(mappingSection).getByRole("combobox"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva collegamento" }));

    await waitFor(() => {
      expect(mocks.mapPresenzeCollaboratorApplicationUser).toHaveBeenCalledWith(
        "token",
        "collab-1",
        null,
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Mapping GAIA rimosso correttamente.",
    );
    expect(mocks.notifyPresenzeCollaboratorDetailUpdated).toHaveBeenCalled();
  });

  test("shows mapping errors when the session expires or the API fails", async () => {
    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Mapping GAIA -> Presenze"),
    ).toBeInTheDocument();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Salva collegamento" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sessione scaduta. Effettua di nuovo l'accesso.",
    );

    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.mapPresenzeCollaboratorApplicationUser.mockRejectedValueOnce(
      new Error("Errore mapping"),
    );
    const mappingSelect = screen.getAllByRole("combobox").at(-1) as HTMLElement;
    fireEvent.change(mappingSelect, {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva collegamento" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Errore mapping",
    );

    mocks.mapPresenzeCollaboratorApplicationUser.mockRejectedValueOnce(
      "errore primitivo",
    );
    fireEvent.click(screen.getByRole("button", { name: "Salva collegamento" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Errore salvataggio mapping",
    );
  });

  test("validates and handles errors in GAIA profile and assignment actions", async () => {
    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));
    expect(
      await screen.findByText(/devi indicare il gruppo operaio/i),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_IMPIEGATI" },
    });
    fireEvent.change(screen.getByPlaceholderText("385"), {
      target: { value: "385" },
    });
    mocks.updatePresenzeCollaboratorContractProfile.mockRejectedValueOnce(
      new Error("Errore profilo"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));
    expect(await screen.findByText("Errore profilo")).toBeInTheDocument();

    mocks.updatePresenzeCollaboratorContractProfile.mockRejectedValueOnce(
      "errore primitivo",
    );
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));
    expect(
      await screen.findByText("Errore salvataggio profilo contrattuale"),
    ).toBeInTheDocument();

    mocks.createPresenzeCollaboratorScheduleAssignment.mockRejectedValueOnce(
      new Error("Errore creazione"),
    );
    fireEvent.change(getTemplateSelect(), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(await screen.findByText("Errore creazione")).toBeInTheDocument();

    mocks.createPresenzeCollaboratorScheduleAssignment.mockRejectedValueOnce(
      "errore primitivo",
    );
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(
      await screen.findByText("Errore creazione assegnazione"),
    ).toBeInTheDocument();
  });

  test("saves an empty GAIA profile and skips duplicate auto-assignment by custom note", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "nota esistente",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByPlaceholderText("420"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.updatePresenzeCollaboratorContractProfile,
      ).toHaveBeenCalledWith("token", "collab-1", {
        contract_kind: null,
        operai_group: null,
        standard_daily_minutes: null,
      });
    });

    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_OPERAI" },
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Gruppo operai")).not.toBeDisabled();
    });
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "agrario" },
    });
    fireEvent.change(screen.getAllByLabelText("Note")[0], {
      target: { value: "nota esistente" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.updatePresenzeCollaboratorContractProfile,
      ).toHaveBeenCalledTimes(2);
    });
    expect(
      mocks.createPresenzeCollaboratorScheduleAssignment,
    ).not.toHaveBeenCalled();
  });

  test("uses the impiegati default minutes when the standard value is empty", async () => {
    const collaboratorWithoutProfile = createCollaborator({
      contract_kind: null,
      standard_daily_minutes: null,
    });
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      collaboratorWithoutProfile,
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: collaboratorWithoutProfile,
      items: [],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_IMPIEGATI" },
    });

    await waitFor(() => {
      expect(screen.getByPlaceholderText("385")).toHaveValue("385");
    });
  });

  test("uses the operai default minutes when the standard value is empty", async () => {
    const collaboratorWithoutProfile = createCollaborator({
      contract_kind: null,
      standard_daily_minutes: null,
    });
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      collaboratorWithoutProfile,
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: collaboratorWithoutProfile,
      items: [],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_OPERAI" },
    });

    await waitFor(() => {
      expect(screen.getByPlaceholderText("420")).toHaveValue("420");
    });
  });

  test("skips profile auto-assignment when the generated note already exists", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "Auto-caricato dal profilo GAIA_OPERAI",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "agrario" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.updatePresenzeCollaboratorContractProfile,
      ).toHaveBeenCalled();
    });
    expect(
      mocks.createPresenzeCollaboratorScheduleAssignment,
    ).not.toHaveBeenCalled();
  });

  test("creates profile auto-assignment when matching assignment has no note", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);
    mocks.createPresenzeCollaboratorScheduleAssignment.mockResolvedValue({
      id: 2,
      collaborator_id: "collab-1",
      template_id: 10,
      valid_from: null,
      valid_to: null,
      notes: "Auto-caricato dal profilo GAIA_OPERAI",
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
      template: null,
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(getTemplateSelect()).toHaveValue("10");
    });
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "agrario" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.createPresenzeCollaboratorScheduleAssignment,
      ).toHaveBeenCalledWith("token", "collab-1", {
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "Auto-caricato dal profilo GAIA_OPERAI",
      });
    });
  });

  test("shows duplicate-assignment warning and recovers when profile templates change", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    await waitFor(() => expect(getTemplateSelect()).toHaveValue("10"));
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_IMPIEGATI" },
    });
    await waitFor(() => {
      expect(getTemplateSelect()).toHaveValue("12");
    });
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_OPERAI" },
    });
    await waitFor(() => {
      expect(getTemplateSelect()).toHaveValue("10");
    });
  });

  test("handles delete-assignment and daily-override failures", async () => {
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({ id: "rec-1" }),
        createDailyRecord({
          id: "rec-2",
          work_date: "2026-06-09",
          reperibilita_unit: "days",
          reperibilita_quantity: 0,
        }),
        createDailyRecord({
          id: "rec-3",
          work_date: "2026-06-10",
          reperibilita_unit: "days",
          reperibilita_quantity: null,
        }),
      ],
    });
    mocks.deletePresenzeScheduleAssignment.mockRejectedValueOnce(
      new Error("Errore eliminazione"),
    );
    mocks.updatePresenzeDailyRecord.mockRejectedValueOnce(
      new Error("Errore rettifica"),
    );

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Operai 07:00-14:00 con 1° e 3° sabato"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Errore eliminazione")).toBeInTheDocument();

    mocks.deletePresenzeScheduleAssignment.mockRejectedValueOnce(
      "errore primitivo",
    );
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(
      await screen.findByText("Errore eliminazione assegnazione"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Salva rettifiche" })[0]);
    expect(await screen.findByText("Errore rettifica")).toBeInTheDocument();

    mocks.updatePresenzeDailyRecord.mockRejectedValueOnce("errore primitivo");
    fireEvent.click(screen.getAllByRole("button", { name: "Salva rettifiche" })[0]);
    expect(
      await screen.findByText("Errore salvataggio rettifica giornaliera"),
    ).toBeInTheDocument();

    mocks.updatePresenzeDailyRecord.mockResolvedValueOnce(
      createDailyRecord({ id: "rec-1", manual_note: "rettifica ok" }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Salva rettifiche" })[0]);
    await waitFor(() => {
      expect(mocks.updatePresenzeDailyRecord).toHaveBeenLastCalledWith(
        "token",
        "rec-1",
        expect.any(Object),
      );
    });
  });

  test("covers embedded success paths for profile, assignment, daily override, and delete", async () => {
    navigationState.searchParams = "embedded=1";
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: "Auto-caricato dal profilo GAIA_OPERAI",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [createDailyRecord({ id: "rec-1" })],
    });
    mocks.updatePresenzeDailyRecord.mockResolvedValue(createDailyRecord({ id: "rec-1" }));
    mocks.createPresenzeCollaboratorScheduleAssignment.mockResolvedValue({
      id: 2,
      collaborator_id: "collab-1",
      template_id: 12,
      valid_from: "2026-06-01",
      valid_to: "2026-06-30",
      notes: "Nuova assegnazione",
      created_at: "2026-06-04T09:00:00Z",
      updated_at: "2026-06-04T09:00:00Z",
      template: {
        id: 12,
        code: "IMP1_STD",
        label: "Impiegati flessibile 07:35-14:00",
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      },
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText("Profilo GAIA e template orari")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Gruppo operai"), {
      target: { value: "agrario" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));

    await waitFor(() => {
      expect(
        mocks.updatePresenzeCollaboratorContractProfile,
      ).toHaveBeenCalledWith("token", "collab-1", {
        contract_kind: "operaio",
        operai_group: "agrario",
        standard_daily_minutes: 420,
      });
    });
    expect(
      mocks.createPresenzeCollaboratorScheduleAssignment,
    ).not.toHaveBeenCalledWith(
      "token",
      "collab-1",
      expect.objectContaining({ template_id: 10 }),
    );

    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_IMPIEGATI" },
    });
    fireEvent.change(getTemplateSelect(), {
      target: { value: "12" },
    });
    fireEvent.change(screen.getByLabelText("Dal"), {
      target: { value: "2026-06-01" },
    });
    fireEvent.change(screen.getByLabelText("Al"), {
      target: { value: "2026-06-30" },
    });
    fireEvent.change(screen.getAllByLabelText("Note")[0], {
      target: { value: "Nuova assegnazione" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi" }));

    await waitFor(() => {
      expect(
        mocks.createPresenzeCollaboratorScheduleAssignment,
      ).toHaveBeenCalledWith("token", "collab-1", {
        template_id: 12,
        valid_from: "2026-06-01",
        valid_to: "2026-06-30",
        notes: "Nuova assegnazione",
      });
    });
    expect(screen.getByLabelText("Dal")).toHaveValue("");
    expect(screen.getByLabelText("Al")).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    await waitFor(() => {
      expect(mocks.updatePresenzeDailyRecord).toHaveBeenCalledWith(
        "token",
        "rec-1",
        expect.any(Object),
      );
    });

    fireEvent.click(screen.getAllByRole("button", { name: "Elimina" })[0]);
    await waitFor(() => {
      expect(mocks.deletePresenzeScheduleAssignment).toHaveBeenCalledWith(
        "token",
        2,
      );
    });
    expect(mocks.notifyPresenzeCollaboratorDetailUpdated).toHaveBeenCalled();
  });

  test("short-circuits assignment, delete, profile, and override actions without a token", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [createDailyRecord({ id: "rec-1" })],
    });
    mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue([
      {
        id: 1,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: {
          id: 10,
          code: "OPE0714_1E3SAB",
          label: "Operai 07:00-14:00 con 1° e 3° sabato",
          company_code: "53",
          is_active: true,
          valid_from: null,
          valid_to: null,
          notes: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          rules: [],
        },
      },
    ]);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText("Profilo GAIA e template orari")).toBeInTheDocument();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Salva profilo GAIA" }));
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
      target: { value: "GAIA_IMPIEGATI" },
    });
    fireEvent.change(getTemplateSelect(), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi" }));

    expect(mocks.updatePresenzeCollaboratorContractProfile).not.toHaveBeenCalled();
    expect(mocks.updatePresenzeDailyRecord).not.toHaveBeenCalled();
    expect(mocks.deletePresenzeScheduleAssignment).not.toHaveBeenCalled();
  });

  test("shows the loading placeholder when no token is available", () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      screen.getByText("Caricamento dettaglio collaboratore..."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Profilo GAIA e template orari"),
    ).not.toBeInTheDocument();
  });

  test("renders load failures", async () => {
    mocks.getCurrentUser.mockRejectedValueOnce(new Error("Errore caricamento"));
    render(<PresenzeCollaboratoreDetailPage />);
    expect(await screen.findByText("Errore caricamento")).toBeInTheDocument();
  });

  test("renders primitive load failures with the default message", async () => {
    mocks.getCurrentUser.mockRejectedValueOnce("errore primitivo");
    render(<PresenzeCollaboratoreDetailPage />);
    expect(
      await screen.findByText("Errore caricamento dettaglio collaboratore"),
    ).toBeInTheDocument();
  });

  test("initializes from calendar fallback data and covers admin bootstrap fallbacks", async () => {
    mocks.listAllPresenzeCollaborators.mockResolvedValue([]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator({
        application_user_id: 7,
        company_label: null,
        company_code: null,
        birth_date: null,
        contract_kind: null,
        operai_group: null,
        standard_daily_minutes: null,
      }),
      items: [
        createDailyRecord({
          id: "rec-init",
          collaborator_id: "collab-1",
          ordinary_minutes: null,
          absence_minutes: null,
          straordinario_minutes: null,
          mpe_minutes: null,
          recovery_day_credit: null,
          recovery_day_debit: null,
          km_value: 12,
          trasferta_minutes: 25,
          reperibilita_unit: "days",
          reperibilita_quantity: 1,
          override_straordinario_minutes: 50,
          override_mpe_minutes: 30,
          manual_note: "nota init",
        }),
      ],
    });
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue({
      detected_collaborators_total: 1,
      collaborators_with_suggestion_total: 0,
      collaborators_without_assignment_total: 1,
      profiles: [],
      presets: [],
      collaborator_suggestions: [],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText(/Matricola 1854 · Nascita n\/d/)).toBeInTheDocument();
    expect(screen.getAllByText("Non impostato").length).toBeGreaterThan(0);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Profilo GAIA")).toHaveValue("");
    expect(getTemplateSelect()).toHaveValue("10");
    expect(screen.getByLabelText("KM")).toHaveValue("12");
    expect(screen.getByPlaceholderText("Minuti")).toHaveValue("25");
    expect(screen.getByLabelText("Straordinario override")).toHaveValue("50");
    expect(screen.getByLabelText("MPE override")).toHaveValue("30");
    expect(
      (screen.getAllByLabelText("Note").at(-1) as HTMLInputElement).value,
    ).toBe("nota init");
  });

  test("renders compact expandable cartellino sections with relevant indicators", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: "operaio",
        operai_group: null,
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
      items: [
        {
          id: "rec-1",
          collaborator_id: "collab-1",
          owner_user_id: 1,
          application_user_id: null,
          work_date: "2026-06-08",
          schedule_code: "OPE0714",
          teo_minutes: 420,
          ordinary_minutes: 420,
          absence_minutes: 0,
          justified_minutes: 0,
          maggiorazione_minutes: 0,
          mpe_minutes: 0,
          straordinario_minutes: 0,
          km_value: null,
          trasferta_minutes: null,
          trasferta_montano: false,
          reperibilita_unit: "none",
          reperibilita_quantity: null,
          override_straordinario_minutes: null,
          override_mpe_minutes: null,
          manual_note: null,
          request_type: null,
          request_description: "Richiesta - Permesso ordinario",
          request_status: "Approvata",
          request_authorized_by: null,
          resolved_absence_cause: "permesso",
          validation_status: "pending",
          validated_by_user_id: null,
          validated_at: null,
          validation_note: null,
          effective_straordinario_minutes: 0,
          effective_mpe_minutes: 0,
          effective_extra_minutes: 0,
          operational_status: "ok",
          operational_formula_code: null,
          operational_expected_minutes: 420,
          operational_worked_minutes: 420,
          operational_missing_minutes: 0,
          operational_mpe_minutes: 0,
          operational_notes: [],
          night_minutes: 0,
          festive_minutes: 0,
          festive_night_minutes: 0,
          ordinary_night_minutes: 0,
          overtime_day_minutes: 0,
          overtime_night_minutes: 0,
          overtime_festive_minutes: 0,
          overtime_festive_night_minutes: 0,
          shift_festive_day_minutes: 0,
          shift_night_minutes: 0,
          shift_festive_night_minutes: 0,
          monthly_night_shift_count: 0,
          ordinary_night_bonus_threshold_met: false,
          ordinary_night_bonus_rate: null,
          stato: "Validata",
          evidenze: null,
          raw_weekday: "Domenica",
          detail_title: null,
          detail_status: "Validata",
          detail_programmed_schedule: "OPE0714",
          detail_effective_schedule: null,
          detail_time_slots: "05:30-12:30",
          detail_schedule_type: "Operaio",
          detail_theoretical_hours: "7:00",
          detail_absence_hours: "0:00",
          detail_day_summary: {
            Attese: "7:00",
            Lavorate: "7:00",
          },
          detail_day_totals: {
            Ordinarie: "7:00",
          },
          detail_requests: [
            {
              Tipo: "Permesso ordinario",
              Stato: "Approvata",
            },
          ],
          detail_anomalies: [],
          detail_punch_rows: [],
          detail_text: null,
          detail_error:
            "Nessun collaboratore giornaliere associato al tuo utente GAIA.",
          special_day: false,
          holiday_kind: null,
          grants_recovery_day: false,
          recovery_day_credit: 0,
          uses_recovery_day: false,
          recovery_day_debit: 0,
          recovery_day_balance_delta: 0,
          raw_payload_json: null,
          source_job_id: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          punches: [],
        },
      ],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText("2026-06-08")).toBeInTheDocument();
    expect(screen.getByText("Riepilogo giornata (2 voci)")).toBeInTheDocument();
    expect(screen.getByText("Totali giornata (1 voce)")).toBeInTheDocument();
    expect(
      screen.getByText("Richieste (Permesso ordinario · 1 voce)"),
    ).toBeInTheDocument();
    const anomaliesSummary = screen.getByText("Anomalie (errore)");
    expect(anomaliesSummary).toBeInTheDocument();
    expect(anomaliesSummary.closest("details")).toHaveAttribute("open");
    expect(
      screen.getByText(
        "Nessun collaboratore giornaliere associato al tuo utente GAIA.",
      ),
    ).toBeInTheDocument();
  });

  test("renders viewer fallbacks for empty anomalies and summary metadata", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      username: "viewer",
      email: "viewer@example.local",
      full_name: "Viewer",
      office_location: null,
      phone_extension: null,
      role: "viewer",
      is_active: true,
      module_accessi: true,
      module_rete: false,
      module_inventario: false,
      module_catasto: false,
      module_utenze: false,
      module_operazioni: false,
      module_riordino: false,
      module_ruolo: false,
      module_presenze: true,
      enabled_modules: ["presenze"],
    });
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator({ application_user_id: 6 }),
      items: [
        createDailyRecord({
          request_description: "Richiesta - Permesso ordinario",
          request_status: "Approvata",
          detail_requests: [{ Tipo: "Permesso ordinario" }],
        }),
      ],
    });
    mocks.getPresenzeCollaboratorSummary.mockResolvedValue({
      collaborator: { id: "collab-1" },
      items: [
        {
          id: "sum-1",
          collaborator_id: "collab-1",
          event_code: null,
          description: "Evento senza codice",
          valid_from: null,
          valid_to: null,
          spettante_minutes: 60,
          fruito_minutes: 0,
          saldo_minutes: 60,
          raw_payload_json: null,
          source_job_id: null,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
        },
      ],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText("2026-06-08")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Anomalie"));
    expect(screen.getByText("Nessuna anomalia.")).toBeInTheDocument();
    expect(
      screen.queryByText("Profilo GAIA e template orari"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Mapping GAIA -> Presenze"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo eventi" }));
    expect(await screen.findByText("Evento senza codice")).toBeInTheDocument();
    expect(screen.getByText(/Codice — · Validita — \/ —/)).toBeInTheDocument();
    expect(mocks.listAllApplicationUsers).not.toHaveBeenCalled();
    expect(mocks.listPresenzeScheduleTemplates).not.toHaveBeenCalled();
    expect(
      mocks.listPresenzeCollaboratorScheduleAssignments,
    ).not.toHaveBeenCalled();
    expect(mocks.getPresenzeScheduleBootstrapPreview).not.toHaveBeenCalled();
  });

  test("renders cartellino fallback values and summary empty state branches", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({
          id: "rec-fallback",
          schedule_code: null,
          stato: null,
          detail_programmed_schedule: null,
          detail_status: null,
          detail_time_slots: null,
          detail_schedule_type: null,
          detail_theoretical_hours: null,
          detail_absence_hours: null,
          teo_minutes: null,
          absence_minutes: null,
          request_description: "Richiesta - Permesso",
          request_status: null,
          resolved_absence_cause: null,
          punches: [{ id: "p-null", sequence: 1, entry_time: null, exit_time: null }],
          detail_day_summary: { Attese: "7:00" },
          detail_day_totals: {},
          detail_requests: [],
          detail_anomalies: [],
          detail_error: null,
        }),
      ],
    });
    mocks.getPresenzeCollaboratorSummary.mockResolvedValue({
      collaborator: { id: "collab-1" },
      items: [],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(await screen.findByText("2026-06-08")).toBeInTheDocument();
    expect(screen.getByText(/Orario — · Stato —/)).toBeInTheDocument();
    expect(screen.getByText(/Fasce:/).parentElement).toHaveTextContent("Fasce: —");
    expect(screen.getByText(/Tipo:/).parentElement).toHaveTextContent("Tipo: —");
    expect(screen.getByText(/Ore teoriche:/).parentElement).toHaveTextContent("Ore teoriche: —");
    expect(screen.getByText(/Ore assenza:/).parentElement).toHaveTextContent("Ore assenza: —");
    expect(screen.getByText("Timbratura 1: — / —")).toBeInTheDocument();
    expect(screen.getByText("Totali giornata")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Riepilogo giornata (1 voce)"));
    expect(screen.getByText("Attese")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Totali giornata"));
    expect(screen.getByText("Nessun totale disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Richiesta:")).toBeInTheDocument();
    expect(screen.getByText("Stato:").parentElement).toHaveTextContent("Stato: —");
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo eventi" }));
    expect(
      await screen.findByText("Nessun riepilogo eventi nel periodo selezionato."),
    ).toBeInTheDocument();
  });

  test("infers GAIA_OPERAI when operai group is present even without a complete contract profile", async () => {
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: null,
        operai_group: "catasto_magazzino",
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
    ]);
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: {
        id: "collab-1",
        owner_user_id: 1,
        application_user_id: null,
        kint: "10159",
        kkint: "{demo}",
        employee_code: "1854",
        company_code: "53",
        company_label: "53 - CBO",
        name: "AMADU SALVATORE",
        birth_date: "1967-02-26",
        contract_kind: null,
        operai_group: "catasto_magazzino",
        standard_daily_minutes: 420,
        is_active: true,
        last_seen_at: "2026-06-04T09:00:00Z",
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
      },
      items: [],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    expect(
      await screen.findByText("Profilo GAIA e template orari"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText("Profilo GAIA")).toHaveValue("GAIA_OPERAI");
    });
  });

  test("R187 characterizes the day summary and totals disclosures of each cartellino record", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({
          id: "rec-totals-only",
          work_date: "2026-06-09",
          detail_day_summary: {},
          detail_day_totals: { Ordinario: "7:00", Extra: "0:30" },
          detail_requests: [],
          detail_anomalies: [],
          detail_error: null,
        }),
        createDailyRecord({
          id: "rec-no-day-details",
          work_date: "2026-06-10",
          detail_day_summary: {},
          detail_day_totals: {},
          detail_requests: [],
          detail_anomalies: [],
          detail_error: null,
        }),
      ],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    const totalsOnlyCard = (await screen.findByText("2026-06-09")).closest(
      "div.rounded-2xl",
    ) as HTMLElement;
    const noDetailsCard = screen
      .getByText("2026-06-10")
      .closest("div.rounded-2xl") as HTMLElement;

    const disclosures = totalsOnlyCard.querySelectorAll("details");
    expect(disclosures).toHaveLength(2);
    const [summaryDisclosure, totalsDisclosure] = Array.from(disclosures);
    const grid = summaryDisclosure.parentElement as HTMLElement;
    expect(grid.className).toBe("mt-3 grid gap-3 xl:grid-cols-2");
    expect(totalsDisclosure.parentElement).toBe(grid);
    for (const disclosure of [summaryDisclosure, totalsDisclosure]) {
      expect(disclosure.className).toBe(
        "rounded-xl border border-white bg-white px-3 py-3 text-sm text-gray-700",
      );
      expect(disclosure.open).toBe(false);
      expect(disclosure.querySelector("summary")?.className).toBe(
        "cursor-pointer font-medium text-gray-900",
      );
      expect(disclosure.querySelector("summary + div")?.className).toBe(
        "mt-2 space-y-1",
      );
    }
    expect(summaryDisclosure.querySelector("summary")).toHaveTextContent(
      /^Riepilogo giornata$/,
    );
    expect(
      within(summaryDisclosure).getByText("Nessun riepilogo disponibile."),
    ).toHaveClass("text-gray-500");
    expect(totalsDisclosure.querySelector("summary")).toHaveTextContent(
      /^Totali giornata \(2 voci\)$/,
    );
    const totalRows = Array.from(
      totalsDisclosure.querySelectorAll("summary + div > div"),
    );
    expect(totalRows.map((row) => row.className)).toEqual([
      "flex items-center justify-between gap-3",
      "flex items-center justify-between gap-3",
    ]);
    expect(totalRows.map((row) => row.innerHTML)).toEqual([
      '<span>Ordinario</span><span class="font-medium text-gray-900">7:00</span>',
      '<span>Extra</span><span class="font-medium text-gray-900">0:30</span>',
    ]);
    expect(
      within(totalsDisclosure).queryByText("Nessun totale disponibile."),
    ).not.toBeInTheDocument();

    expect(noDetailsCard.querySelectorAll("details")).toHaveLength(0);
    expect(within(noDetailsCard).queryByText(/Riepilogo giornata/)).toBeNull();
    expect(within(noDetailsCard).queryByText(/Totali giornata/)).toBeNull();
  });

  test.each([
    {
      scenario: "suggested template wins over the profile default (normalized code)",
      suggestedCode: " ope0736_std ",
      defaultCode: "OPE0714_1E3SAB",
      assignableCodes: ["OPE0714_1E3SAB", "OPE0736_STD"],
      expectedValue: "13",
      expectedGuide: "OPE0714_1E3SAB · Operai 07:00-14:00 con 1° e 3° sabato",
    },
    {
      scenario: "profile default wins when the suggestion is outside the profile list",
      suggestedCode: "IMP1_STD",
      defaultCode: " ope0736_std ",
      assignableCodes: ["OPE0714_1E3SAB", "OPE0736_STD"],
      expectedValue: "13",
      expectedGuide: " ope0736_std  · Operai 07:36 standard",
    },
    {
      scenario: "first assignable template when the default is outside the profile list",
      suggestedCode: null,
      defaultCode: "imp1_std",
      assignableCodes: ["OPE0714_1E3SAB", "OPE0736_STD"],
      expectedValue: "10",
      expectedGuide: "imp1_std · Impiegati flessibile 07:35-14:00",
    },
    {
      scenario: "first assignable template when suggestion is blank and default is unknown",
      suggestedCode: "   ",
      defaultCode: "MISSING",
      assignableCodes: ["OPE0736_STD", "OPE0714_1E3SAB"],
      expectedValue: "10",
      expectedGuide: "MISSING",
    },
    {
      scenario: "no selection when the profile has no assignable template",
      suggestedCode: "OPE0714_1E3SAB",
      defaultCode: "OPE0714_1E3SAB",
      assignableCodes: ["UNKNOWN_CODE"],
      expectedValue: "",
      expectedGuide: "OPE0714_1E3SAB · Operai 07:00-14:00 con 1° e 3° sabato",
    },
  ])(
    "R227 characterizes template lookup by code: $scenario",
    async ({
      suggestedCode,
      defaultCode,
      assignableCodes,
      expectedValue,
      expectedGuide,
    }) => {
      const makeTemplate = (id: number, code: string, label: string) => ({
        id,
        code,
        label,
        company_code: "53",
        is_active: true,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        rules: [],
      });
      mocks.listPresenzeScheduleTemplates.mockResolvedValue([
        makeTemplate(10, "OPE0714_1E3SAB", "Operai 07:00-14:00 con 1° e 3° sabato"),
        makeTemplate(13, "OPE0736_STD", "Operai 07:36 standard"),
        makeTemplate(12, "IMP1_STD", "Impiegati flessibile 07:35-14:00"),
      ]);
      mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue({
        detected_collaborators_total: 1,
        collaborators_with_suggestion_total: 1,
        collaborators_without_assignment_total: 1,
        profiles: [
          {
            profile_code: "GAIA_OPERAI",
            profile_label: "Profilo Operai",
            description: "Profilo operai",
            default_template_code: defaultCode,
            template_codes: assignableCodes,
            assignable_template_codes: assignableCodes,
            inherited_template_codes: [],
            rule_summaries: [],
            active: true,
          },
        ],
        presets: [],
        collaborator_suggestions: [
          {
            collaborator_id: "collab-1",
            employee_code: "1854",
            collaborator_name: "AMADU SALVATORE",
            company_code: "53",
            dominant_schedule_code: "OPE0714",
            schedule_codes: ["OPE0714"],
            assigned_template_code: null,
            suggested_template_code: suggestedCode,
            suggested_template_label: null,
            suggestion_confidence: "high",
            suggestion_reason: "Caratterizzazione R227.",
            already_assigned: false,
            configuration_status: "unassigned",
            configuration_notes: [],
          },
        ],
      });

      render(<PresenzeCollaboratoreDetailPage />);

      expect(
        await screen.findByText("Profilo GAIA e template orari"),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(getTemplateSelect()).toHaveValue(expectedValue);
      });
      expect(
        screen.getByText("Predefinito").nextElementSibling?.textContent,
      ).toBe(expectedGuide);
    },
  );

  test("R259 characterizes the request and anomaly disclosures of each cartellino record", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({
          id: "rec-lists",
          work_date: "2026-06-11",
          detail_requests: [
            { Tipo: "Ferie", Stato: "Approvata" },
            { Tipo: "Permesso", Ore: "2:00" },
          ],
          detail_anomalies: [
            { Codice: "A01", Descrizione: "Timbratura mancante" },
            { Codice: "A02" },
          ],
          detail_error: null,
        }),
        createDailyRecord({
          id: "rec-error-only",
          work_date: "2026-06-12",
          detail_requests: [],
          detail_anomalies: [],
          detail_error: "Dettaglio INAZ non disponibile.",
        }),
        createDailyRecord({
          id: "rec-single-error",
          work_date: "2026-06-13",
          detail_requests: [{ Tipo: "  Malattia  " }],
          detail_anomalies: [{ Codice: "", Descrizione: "Uscita anticipata" }],
          detail_error: "Errore parziale.",
        }),
        createDailyRecord({
          id: "rec-request-only",
          work_date: "2026-06-14",
          detail_requests: [{ Tipo: "Recupero" }],
          detail_anomalies: [],
          detail_error: null,
        }),
        createDailyRecord({
          id: "rec-no-lists",
          work_date: "2026-06-15",
          detail_requests: [],
          detail_anomalies: [],
          detail_error: null,
        }),
      ],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    const cardFor = async (workDate: string) =>
      (await screen.findByText(workDate)).closest(
        "div.rounded-2xl",
      ) as HTMLElement;
    const disclosuresOf = (card: HTMLElement) => {
      const disclosures = Array.from(card.querySelectorAll("details"));
      expect(disclosures).toHaveLength(2);
      const grid = disclosures[0].parentElement as HTMLElement;
      expect(grid.className).toBe("mt-3 grid gap-3 xl:grid-cols-2");
      expect(disclosures[1].parentElement).toBe(grid);
      for (const disclosure of disclosures) {
        expect(disclosure.className).toBe(
          "rounded-xl border border-white bg-white px-3 py-3 text-sm text-gray-700",
        );
        expect(disclosure.querySelector("summary")?.className).toBe(
          "cursor-pointer font-medium text-gray-900",
        );
        expect(disclosure.querySelector("summary + div")?.className).toBe(
          "mt-2 space-y-2",
        );
        expect(disclosure.children).toHaveLength(2);
      }
      return disclosures;
    };
    const bodyOf = (disclosure: HTMLElement) =>
      (disclosure.querySelector("summary + div") as HTMLElement).innerHTML;

    const [listRequests, listAnomalies] = disclosuresOf(
      await cardFor("2026-06-11"),
    );
    expect(listRequests.hasAttribute("open")).toBe(false);
    expect(listAnomalies.hasAttribute("open")).toBe(false);
    expect(listRequests.querySelector("summary")?.textContent).toBe(
      "Richieste (2 voci)",
    );
    expect(listAnomalies.querySelector("summary")?.textContent).toBe(
      "Anomalie (2 voci)",
    );
    expect(bodyOf(listRequests)).toBe(
      '<div><p><span class="font-medium text-gray-900">Tipo:</span> Ferie</p>' +
        '<p><span class="font-medium text-gray-900">Stato:</span> Approvata</p></div>' +
        '<div><p><span class="font-medium text-gray-900">Tipo:</span> Permesso</p>' +
        '<p><span class="font-medium text-gray-900">Ore:</span> 2:00</p></div>',
    );
    expect(bodyOf(listAnomalies)).toBe(
      '<div><p><span class="font-medium text-gray-900">Codice:</span> A01</p>' +
        '<p><span class="font-medium text-gray-900">Descrizione:</span> Timbratura mancante</p></div>' +
        '<div><p><span class="font-medium text-gray-900">Codice:</span> A02</p></div>',
    );

    const [errorRequests, errorAnomalies] = disclosuresOf(
      await cardFor("2026-06-12"),
    );
    expect(errorRequests.hasAttribute("open")).toBe(false);
    expect(errorAnomalies.hasAttribute("open")).toBe(true);
    expect(errorRequests.querySelector("summary")?.textContent).toBe(
      "Richieste",
    );
    expect(errorAnomalies.querySelector("summary")?.textContent).toBe(
      "Anomalie (errore)",
    );
    expect(bodyOf(errorRequests)).toBe(
      '<p class="text-gray-500">Nessuna richiesta.</p>',
    );
    expect(bodyOf(errorAnomalies)).toBe(
      '<p class="text-red-600">Dettaglio INAZ non disponibile.</p>',
    );

    const [singleRequests, singleAnomalies] = disclosuresOf(
      await cardFor("2026-06-13"),
    );
    expect(singleRequests.hasAttribute("open")).toBe(false);
    expect(singleAnomalies.hasAttribute("open")).toBe(true);
    expect(singleRequests.querySelector("summary")?.textContent).toBe(
      "Richieste (Malattia · 1 voce)",
    );
    expect(singleAnomalies.querySelector("summary")?.textContent).toBe(
      "Anomalie (errore · Uscita anticipata · 1 voce)",
    );
    expect(bodyOf(singleRequests)).toBe(
      '<div><p><span class="font-medium text-gray-900">Tipo:</span>   Malattia  </p></div>',
    );
    expect(bodyOf(singleAnomalies)).toBe(
      '<div><p><span class="font-medium text-gray-900">Codice:</span> </p>' +
        '<p><span class="font-medium text-gray-900">Descrizione:</span> Uscita anticipata</p></div>',
    );

    const [onlyRequests, onlyAnomalies] = disclosuresOf(
      await cardFor("2026-06-14"),
    );
    expect(onlyAnomalies.hasAttribute("open")).toBe(false);
    expect(onlyRequests.querySelector("summary")?.textContent).toBe(
      "Richieste (Recupero · 1 voce)",
    );
    expect(onlyAnomalies.querySelector("summary")?.textContent).toBe(
      "Anomalie",
    );
    expect(bodyOf(onlyAnomalies)).toBe(
      '<p class="text-gray-500">Nessuna anomalia.</p>',
    );

    const noListsCard = await cardFor("2026-06-15");
    expect(noListsCard.querySelectorAll("details")).toHaveLength(0);
    expect(within(noListsCard).queryByText(/Richieste/)).toBeNull();
    expect(within(noListsCard).queryByText(/Anomalie/)).toBeNull();
  });

  test("H06 characterizes the read-only sections of each cartellino record", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({
          id: "rec-full",
          work_date: "2026-06-16",
          detail_programmed_schedule: "OPE0714",
          schedule_code: "IGNORED",
          detail_status: "Validata",
          stato: "IGNORED",
          ordinary_minutes: 420,
          absence_minutes: 30,
          straordinario_minutes: 90,
          mpe_minutes: 15,
          resolved_absence_cause: "banca_ore",
          request_description: "Richiesta - Permesso",
          request_status: "Approvata",
          special_day: true,
          grants_recovery_day: true,
          recovery_day_credit: 1,
          uses_recovery_day: true,
          recovery_day_debit: 1,
          detail_time_slots: "05:30-12:30",
          detail_schedule_type: "Operaio",
          detail_theoretical_hours: "7:00",
          detail_absence_hours: "0:30",
          punches: [
            { id: "p-a", sequence: 1, entry_time: "05:30", exit_time: "12:30" },
            { id: "p-b", sequence: 2, entry_time: null, exit_time: "14:00" },
          ],
          evidenze: "Timbratura corretta",
          effective_extra_minutes: 105,
        }),
        createDailyRecord({
          id: "rec-fallback",
          work_date: "2026-06-17",
          detail_programmed_schedule: null,
          schedule_code: null,
          detail_status: null,
          stato: null,
          ordinary_minutes: null,
          absence_minutes: null,
          straordinario_minutes: null,
          mpe_minutes: null,
          teo_minutes: null,
          detail_time_slots: null,
          detail_schedule_type: null,
          detail_theoretical_hours: null,
          detail_absence_hours: null,
          effective_extra_minutes: null,
        }),
        createDailyRecord({
          id: "rec-partial",
          work_date: "2026-06-18",
          detail_programmed_schedule: null,
          schedule_code: "OPE0613",
          detail_status: null,
          stato: "Da validare",
          teo_minutes: 390,
          absence_minutes: 60,
          detail_theoretical_hours: null,
          detail_absence_hours: null,
          request_status: "In attesa",
          holiday_kind: "ordinary",
          punches: [
            { id: "p-c", sequence: 1, entry_time: "07:00", exit_time: null },
          ],
          effective_extra_minutes: 0,
        }),
      ],
    });

    render(<PresenzeCollaboratoreDetailPage />);

    const cardFor = async (workDate: string) =>
      (await screen.findByText(workDate)).closest(
        "div.rounded-2xl",
      ) as HTMLElement;
    const readOnlySectionsOf = (card: HTMLElement) =>
      Array.from(card.children)
        .filter((child) => child.querySelector("input") === null)
        .map((child) => child.outerHTML);
    const recoveryFooterOf = (card: HTMLElement) => {
      const footer = within(card)
        .getByRole("button", { name: "Salva rettifiche" })
        .parentElement as HTMLElement;
      expect(footer.className).toBe("mt-3 flex flex-wrap items-center gap-3");
      return footer.innerHTML;
    };

    expect(readOnlySectionsOf(await cardFor("2026-06-16"))).toEqual([
      '<div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between"><div><p class="font-medium text-gray-900">2026-06-16</p><p class="text-xs text-gray-500">Orario OPE0714 · Stato Validata</p></div><div class="flex flex-wrap gap-2 text-xs"><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Ord. 7.00 h</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Ass. 0.50 h</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Straord. 1.50 h</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">MPE 0.25 h</span><span class="rounded-full bg-sky-100 px-2.5 py-1 text-sky-800">Banca ore</span><span class="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">Giorno speciale</span><span class="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">Recupero +1</span></div></div>',
      '<div class="mt-3 grid gap-3 md:grid-cols-4"><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Fasce:</span> 05:30-12:30</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Tipo:</span> Operaio</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Ore teoriche:</span> 7:00</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Ore assenza:</span> 0:30</div></div>',
      '<div class="mt-3 grid gap-3 md:grid-cols-4"><div class="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900"><span class="font-medium text-sky-950">Causale:</span> Banca ore</div><div class="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900 md:col-span-2"><span class="font-medium text-sky-950">Richiesta:</span> Permesso</div><div class="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900"><span class="font-medium text-sky-950">Stato:</span> Approvata</div></div>',
      '<div class="mt-3 grid gap-2 md:grid-cols-3"><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">Timbratura 1: 05:30 / 12:30</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">Timbratura 2: — / 14:00</div></div>',
      '<p class="mt-3 text-sm text-gray-600">Evidenze: Timbratura corretta</p>',
    ]);
    expect(recoveryFooterOf(await cardFor("2026-06-16"))).toBe(
      '<span class="text-xs text-gray-500">Effettivo extra: 1.75 h</span><span class="text-xs font-medium text-violet-700">Recupero maturato: 1 giorno</span><span class="text-xs font-medium text-fuchsia-700">Recupero fruito: 1 giorno</span><button class="btn-primary" type="button">Salva rettifiche</button>',
    );
    expect(readOnlySectionsOf(await cardFor("2026-06-17"))).toEqual([
      '<div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between"><div><p class="font-medium text-gray-900">2026-06-17</p><p class="text-xs text-gray-500">Orario — · Stato —</p></div><div class="flex flex-wrap gap-2 text-xs"><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Ord. —</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Ass. —</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Straord. —</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">MPE —</span></div></div>',
      '<div class="mt-3 grid gap-3 md:grid-cols-4"><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Fasce:</span> —</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Tipo:</span> —</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Ore teoriche:</span> —</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Ore assenza:</span> —</div></div>',
      '<div class="mt-3 grid gap-2 md:grid-cols-3"></div>',
    ]);
    expect(recoveryFooterOf(await cardFor("2026-06-17"))).toBe(
      '<span class="text-xs text-gray-500">Effettivo extra: —</span><button class="btn-primary" type="button">Salva rettifiche</button>',
    );
    expect(readOnlySectionsOf(await cardFor("2026-06-18"))).toEqual([
      '<div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between"><div><p class="font-medium text-gray-900">2026-06-18</p><p class="text-xs text-gray-500">Orario OPE0613 · Stato Da validare</p></div><div class="flex flex-wrap gap-2 text-xs"><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Ord. 7.00 h</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Ass. 1.00 h</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">Straord. 0.00 h</span><span class="rounded-full bg-white px-2.5 py-1 text-gray-700">MPE 0.00 h</span><span class="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">Festivita ordinaria</span></div></div>',
      '<div class="mt-3 grid gap-3 md:grid-cols-4"><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Fasce:</span> 05:30-12:30</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Tipo:</span> Operaio</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Ore teoriche:</span> 6.50 h</div><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700"><span class="font-medium text-gray-900">Ore assenza:</span> 1.00 h</div></div>',
      '<div class="mt-3 grid gap-3 md:grid-cols-4"><div class="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900"><span class="font-medium text-sky-950">Causale:</span> —</div><div class="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900 md:col-span-2"><span class="font-medium text-sky-950">Richiesta:</span> —</div><div class="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-900"><span class="font-medium text-sky-950">Stato:</span> In attesa</div></div>',
      '<div class="mt-3 grid gap-2 md:grid-cols-3"><div class="rounded-xl border border-white bg-white px-3 py-2 text-sm text-gray-700">Timbratura 1: 07:00 / —</div></div>',
    ]);
    expect(recoveryFooterOf(await cardFor("2026-06-18"))).toBe(
      '<span class="text-xs text-gray-500">Effettivo extra: 0.00 h</span><button class="btn-primary" type="button">Salva rettifiche</button>',
    );
  });

  describe("R708 characterizes handleSaveContractProfile", () => {
    type ProfileSaveCase = {
      name: string;
      embedded?: boolean;
      profile?: string;
      group?: string;
      minutes?: string;
      from?: string;
      to?: string;
      notes?: string;
      assignments?: Array<{
        template_id: number;
        valid_from: string | null;
        valid_to: string | null;
        notes: string | null;
      }>;
      expectedTemplate?: string;
      expectedUpdate: Record<string, unknown> | null;
      expectedCreate: Record<string, unknown> | null;
      expectedError?: string;
    };

    const profileSaveCases: ProfileSaveCase[] = [
      {
        name: "operai with group creates the auto-loaded template",
        group: "agrario",
        expectedTemplate: "10",
        expectedUpdate: {
          contract_kind: "operaio",
          operai_group: "agrario",
          standard_daily_minutes: 420,
        },
        expectedCreate: {
          template_id: 10,
          valid_from: null,
          valid_to: null,
          notes: "Auto-caricato dal profilo GAIA_OPERAI",
        },
      },
      {
        name: "operai without group stops before any API call",
        group: "",
        expectedUpdate: null,
        expectedCreate: null,
        expectedError:
          "Per il profilo GAIA_OPERAI devi indicare il gruppo operaio.",
      },
      {
        name: "impiegati with blank minutes sends null minutes and trimmed notes",
        embedded: true,
        profile: "GAIA_IMPIEGATI",
        minutes: "   ",
        from: "2026-07-01",
        notes: "  nota manuale  ",
        expectedTemplate: "12",
        expectedUpdate: {
          contract_kind: "impiegato",
          operai_group: null,
          standard_daily_minutes: null,
        },
        expectedCreate: {
          template_id: 12,
          valid_from: "2026-07-01",
          valid_to: null,
          notes: "nota manuale",
        },
      },
      {
        name: "empty profile never creates an assignment",
        embedded: true,
        profile: "",
        minutes: "300",
        expectedUpdate: {
          contract_kind: null,
          operai_group: null,
          standard_daily_minutes: 300,
        },
        expectedCreate: null,
      },
      {
        name: "equivalent dated assignment with the custom note is skipped",
        group: "catasto_magazzino",
        from: "2026-07-01",
        to: "2026-12-31",
        notes: " nota ",
        assignments: [
          {
            template_id: 10,
            valid_from: "2026-07-01",
            valid_to: "2026-12-31",
            notes: "nota",
          },
        ],
        expectedTemplate: "10",
        expectedUpdate: {
          contract_kind: "operaio",
          operai_group: "catasto_magazzino",
          standard_daily_minutes: 420,
        },
        expectedCreate: null,
      },
      {
        name: "assignment differing only by end date is still created",
        group: "agrario",
        from: "2026-07-01",
        to: "2026-12-31",
        assignments: [
          {
            template_id: 10,
            valid_from: "2026-07-01",
            valid_to: null,
            notes: "Auto-caricato dal profilo GAIA_OPERAI",
          },
        ],
        expectedTemplate: "10",
        expectedUpdate: {
          contract_kind: "operaio",
          operai_group: "agrario",
          standard_daily_minutes: 420,
        },
        expectedCreate: {
          template_id: 10,
          valid_from: "2026-07-01",
          valid_to: "2026-12-31",
          notes: "Auto-caricato dal profilo GAIA_OPERAI",
        },
      },
      {
        name: "assignment differing only by start date is still created",
        group: "agrario",
        from: "2026-08-01",
        assignments: [
          {
            template_id: 10,
            valid_from: null,
            valid_to: null,
            notes: "Auto-caricato dal profilo GAIA_OPERAI",
          },
        ],
        expectedTemplate: "10",
        expectedUpdate: {
          contract_kind: "operaio",
          operai_group: "agrario",
          standard_daily_minutes: 420,
        },
        expectedCreate: {
          template_id: 10,
          valid_from: "2026-08-01",
          valid_to: null,
          notes: "Auto-caricato dal profilo GAIA_OPERAI",
        },
      },
      {
        name: "assignment of another template does not count as equivalent",
        group: "agrario",
        assignments: [
          {
            template_id: 11,
            valid_from: null,
            valid_to: null,
            notes: "Auto-caricato dal profilo GAIA_OPERAI",
          },
        ],
        expectedTemplate: "10",
        expectedUpdate: {
          contract_kind: "operaio",
          operai_group: "agrario",
          standard_daily_minutes: 420,
        },
        expectedCreate: {
          template_id: 10,
          valid_from: null,
          valid_to: null,
          notes: "Auto-caricato dal profilo GAIA_OPERAI",
        },
      },
    ];

    test.each(profileSaveCases)("$name", async (testCase) => {
      navigationState.searchParams = testCase.embedded ? "embedded=1" : "";
      mocks.listPresenzeCollaboratorScheduleAssignments.mockResolvedValue(
        (testCase.assignments ?? []).map((assignment, index) => ({
          id: index + 1,
          collaborator_id: "collab-1",
          ...assignment,
          created_at: "2026-06-04T09:00:00Z",
          updated_at: "2026-06-04T09:00:00Z",
          template: null,
        })),
      );
      mocks.createPresenzeCollaboratorScheduleAssignment.mockResolvedValue({
        id: 50,
        collaborator_id: "collab-1",
        template_id: 10,
        valid_from: null,
        valid_to: null,
        notes: null,
        created_at: "2026-06-04T09:00:00Z",
        updated_at: "2026-06-04T09:00:00Z",
        template: null,
      });

      render(<PresenzeCollaboratoreDetailPage />);
      expect(
        await screen.findByText("Profilo GAIA e template orari"),
      ).toBeInTheDocument();
      if (testCase.profile !== undefined) {
        fireEvent.change(screen.getByLabelText("Profilo GAIA"), {
          target: { value: testCase.profile },
        });
      }
      if (testCase.group !== undefined) {
        fireEvent.change(screen.getByLabelText("Gruppo operai"), {
          target: { value: testCase.group },
        });
      }
      if (testCase.minutes !== undefined) {
        fireEvent.change(screen.getByLabelText(/Standard giornaliero/), {
          target: { value: testCase.minutes },
        });
      }
      if (testCase.from !== undefined) {
        fireEvent.change(screen.getByLabelText("Dal"), {
          target: { value: testCase.from },
        });
      }
      if (testCase.to !== undefined) {
        fireEvent.change(screen.getByLabelText("Al"), {
          target: { value: testCase.to },
        });
      }
      if (testCase.notes !== undefined) {
        fireEvent.change(screen.getAllByLabelText("Note")[0], {
          target: { value: testCase.notes },
        });
      }
      if (testCase.expectedTemplate !== undefined) {
        await waitFor(() => {
          expect(getTemplateSelect()).toHaveValue(testCase.expectedTemplate);
        });
      }
      const loadsBeforeSave =
        mocks.listPresenzeCollaboratorScheduleAssignments.mock.calls.length;

      fireEvent.click(
        screen.getByRole("button", { name: "Salva profilo GAIA" }),
      );

      if (testCase.expectedError !== undefined) {
        expect(
          await screen.findByText(testCase.expectedError),
        ).toBeInTheDocument();
      } else {
        await waitFor(() => {
          expect(
            mocks.listPresenzeCollaboratorScheduleAssignments,
          ).toHaveBeenCalledTimes(loadsBeforeSave + 1);
        });
      }
      expect(
        screen.getByRole("button", { name: "Salva profilo GAIA" }),
      ).not.toBeDisabled();

      if (testCase.expectedUpdate === null) {
        expect(
          mocks.updatePresenzeCollaboratorContractProfile,
        ).not.toHaveBeenCalled();
      } else {
        expect(
          mocks.updatePresenzeCollaboratorContractProfile.mock.calls,
        ).toEqual([["token", "collab-1", testCase.expectedUpdate]]);
      }
      if (testCase.expectedCreate === null) {
        expect(
          mocks.createPresenzeCollaboratorScheduleAssignment,
        ).not.toHaveBeenCalled();
      } else {
        expect(
          mocks.createPresenzeCollaboratorScheduleAssignment.mock.calls,
        ).toEqual([["token", "collab-1", testCase.expectedCreate]]);
        const updateOrder =
          mocks.updatePresenzeCollaboratorContractProfile.mock
            .invocationCallOrder[0];
        const createOrder =
          mocks.createPresenzeCollaboratorScheduleAssignment.mock
            .invocationCallOrder[0];
        const reloadOrder =
          mocks.listPresenzeCollaboratorScheduleAssignments.mock
            .invocationCallOrder[loadsBeforeSave];
        expect(updateOrder).toBeLessThan(createOrder);
        expect(createOrder).toBeLessThan(reloadOrder);
      }
      const expectedNotifications =
        testCase.embedded && testCase.expectedError === undefined ? 1 : 0;
      expect(
        mocks.notifyPresenzeCollaboratorDetailUpdated,
      ).toHaveBeenCalledTimes(expectedNotifications);
    });
  });

  test("R869 keeps daily override edits scoped to their own cartellino record", async () => {
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
      collaborator: createCollaborator(),
      items: [
        createDailyRecord({ id: "rec-1", km_value: 5, manual_note: "Prima" }),
        createDailyRecord({ id: "rec-2", trasferta_montano: true }),
      ],
    });
    mocks.updatePresenzeDailyRecord.mockImplementation(
      async (_token: string, recordId: string) =>
        createDailyRecord({ id: recordId }),
    );

    render(<PresenzeCollaboratoreDetailPage />);

    const saveButtons = await screen.findAllByRole("button", {
      name: "Salva rettifiche",
    });
    expect(saveButtons).toHaveLength(2);
    const kmInputs = screen.getAllByLabelText("KM");
    expect(kmInputs.map((input) => (input as HTMLInputElement).value)).toEqual(
      ["5", ""],
    );

    fireEvent.change(kmInputs[1], { target: { value: "9" } });
    fireEvent.change(screen.getAllByPlaceholderText("Minuti")[1], {
      target: { value: "20" },
    });
    fireEvent.click(screen.getAllByLabelText("Comune montano")[1]);
    fireEvent.click(
      screen.getAllByLabelText("Segna reperibilita per l'intera giornata")[1],
    );
    fireEvent.change(screen.getAllByLabelText("MPE override")[1], {
      target: { value: "12" },
    });
    expect(kmInputs.map((input) => (input as HTMLInputElement).value)).toEqual(
      ["5", "9"],
    );

    fireEvent.click(saveButtons[0]);
    await waitFor(() => {
      expect(mocks.updatePresenzeDailyRecord).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(saveButtons[1]);
    await waitFor(() => {
      expect(mocks.updatePresenzeDailyRecord).toHaveBeenCalledTimes(2);
    });

    expect(mocks.updatePresenzeDailyRecord.mock.calls).toEqual([
      [
        "token",
        "rec-1",
        {
          km_value: 5,
          trasferta_minutes: null,
          trasferta_montano: false,
          reperibilita_unit: "none",
          reperibilita_quantity: null,
          override_straordinario_minutes: null,
          override_mpe_minutes: null,
          manual_note: "Prima",
        },
      ],
      [
        "token",
        "rec-2",
        {
          km_value: 9,
          trasferta_minutes: 20,
          trasferta_montano: false,
          reperibilita_unit: "days",
          reperibilita_quantity: 1,
          override_straordinario_minutes: null,
          override_mpe_minutes: 12,
          manual_note: null,
        },
      ],
    ]);
  });

  describe("R1092 characterizes loadDetailData", () => {
    const callOrder = (mock: { mock: { invocationCallOrder: number[] } }) =>
      mock.mock.invocationCallOrder[0];

    test.each([
      { role: "admin", manages: true },
      { role: "super_admin", manages: true },
      { role: "viewer", manages: false },
      { role: "reviewer", manages: false },
    ])(
      "gates the parallel loads for role $role",
      async ({ role, manages }) => {
        const sessionUser = {
          ...(await mocks.getCurrentUser.getMockImplementation()?.()),
          role,
        };
        mocks.getCurrentUser.mockResolvedValue(sessionUser);
        const { start, end } = currentMonthBounds();

        render(<PresenzeCollaboratoreDetailPage />);

        expect(await screen.findByText("AMADU SALVATORE")).toBeInTheDocument();
        expect(mocks.getCurrentUser).toHaveBeenCalledTimes(1);
        expect(mocks.getCurrentUser).toHaveBeenCalledWith("token");
        expect(mocks.listAllPresenzeCollaborators.mock.calls).toEqual([
          ["token"],
        ]);
        expect(mocks.getPresenzeCollaboratorCalendar.mock.calls).toEqual([
          ["token", "collab-1", start, end],
        ]);
        expect(mocks.getPresenzeCollaboratorSummary.mock.calls).toEqual([
          ["token", "collab-1", start, end],
        ]);
        expect(mocks.listAllApplicationUsers.mock.calls).toEqual(
          manages ? [["token"]] : [],
        );
        expect(mocks.listPresenzeScheduleTemplates.mock.calls).toEqual(
          manages ? [["token"]] : [],
        );
        expect(
          mocks.listPresenzeCollaboratorScheduleAssignments.mock.calls,
        ).toEqual(manages ? [["token", "collab-1"]] : []);
        expect(mocks.getPresenzeScheduleBootstrapPreview.mock.calls).toEqual(
          manages ? [["token"]] : [],
        );
        const sequence = [
          mocks.getCurrentUser,
          ...(manages ? [mocks.listAllApplicationUsers] : []),
          mocks.listAllPresenzeCollaborators,
          mocks.getPresenzeCollaboratorCalendar,
          mocks.getPresenzeCollaboratorSummary,
          ...(manages
            ? [
                mocks.listPresenzeScheduleTemplates,
                mocks.listPresenzeCollaboratorScheduleAssignments,
                mocks.getPresenzeScheduleBootstrapPreview,
              ]
            : []),
        ].map(callOrder);
        expect(sequence).toEqual([...sequence].sort((a, b) => a - b));
        expect(screen.queryAllByLabelText("KM")).toHaveLength(0);
        expect(
          screen.queryByText("Mapping GAIA -> Presenze") !== null,
        ).toBe(manages);
        expect(
          screen.queryAllByRole("option", { name: "Nessun mapping" }),
        ).toHaveLength(manages ? 1 : 0);
      },
    );

    test.each([
      {
        source: "the collaborator list",
        listed: true,
        expectedName: "DA LISTA",
        expectedMapping: "7",
        expectedMinutes: "0",
      },
      {
        source: "the calendar fallback",
        listed: false,
        expectedName: "DA CALENDARIO",
        expectedMapping: "",
        expectedMinutes: "",
      },
    ])(
      "resolves the collaborator from $source and seeds the forms",
      async ({ listed, expectedName, expectedMapping, expectedMinutes }) => {
        mocks.listAllPresenzeCollaborators.mockResolvedValue([
          createCollaborator({ id: "collab-9", name: "ALTRO" }),
          ...(listed
            ? [
                createCollaborator({
                  name: "DA LISTA",
                  contract_kind: null,
                  application_user_id: 7,
                  standard_daily_minutes: 0,
                }),
              ]
            : []),
        ]);
        mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({
          collaborator: createCollaborator({
            name: "DA CALENDARIO",
            contract_kind: null,
            application_user_id: null,
            standard_daily_minutes: null,
          }),
          items: [
            createDailyRecord({
              id: "rec-zero",
              km_value: 0,
              trasferta_minutes: 0,
              override_straordinario_minutes: 0,
              override_mpe_minutes: 0,
              manual_note: "",
            }),
            createDailyRecord({
              id: "rec-null",
              work_date: "2026-06-09",
              km_value: null,
              trasferta_minutes: null,
              override_straordinario_minutes: null,
              override_mpe_minutes: null,
              manual_note: null,
            }),
            createDailyRecord({
              id: "rec-value",
              work_date: "2026-06-10",
              km_value: 3.5,
              trasferta_minutes: 45,
              override_straordinario_minutes: 15,
              override_mpe_minutes: 20,
              manual_note: "nota",
            }),
          ],
        });

        render(<PresenzeCollaboratoreDetailPage />);

        expect(await screen.findByText(expectedName)).toBeInTheDocument();
        const values = (label: string) =>
          screen
            .getAllByLabelText(label)
            .map((input) => (input as HTMLInputElement).value);
        expect(values("KM")).toEqual(["0", "", "3.5"]);
        expect(
          screen
            .getAllByPlaceholderText("Minuti")
            .map((input) => (input as HTMLInputElement).value),
        ).toEqual(["0", "", "45"]);
        expect(values("Straordinario override")).toEqual(["0", "", "15"]);
        expect(values("MPE override")).toEqual(["0", "", "20"]);
        expect(
          (
            screen.getByText("Standard giornaliero (minuti)").querySelector(
              "input",
            ) as HTMLInputElement
          ).value,
        ).toBe(expectedMinutes);
        expect(
          (
            screen.getByRole("option", { name: "Nessun mapping" })
              .parentElement as HTMLSelectElement
          ).value,
        ).toBe(expectedMapping);
      },
    );
  });
});
