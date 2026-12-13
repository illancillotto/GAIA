import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeConfigurazionePage from "@/app/presenze/configurazione/page";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  listAllPresenzeCollaborators: vi.fn(),
  listPresenzeScheduleTemplates: vi.fn(),
  getPresenzeScheduleBootstrapPreview: vi.fn(),
  getPresenzeBankHoursGuidanceConfig: vi.fn(),
  listPresenzeBankHoursGuidanceConfigHistory: vi.fn(),
  updatePresenzeBankHoursGuidanceConfig: vi.fn(),
  applyPresenzeScheduleBootstrap: vi.fn(),
  createPresenzeCollaboratorScheduleAssignment: vi.fn(),
  createPresenzeScheduleRule: vi.fn(),
  createPresenzeScheduleTemplate: vi.fn(),
  deletePresenzeScheduleRule: vi.fn(),
  deletePresenzeScheduleTemplate: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  applyPresenzeScheduleBootstrap: mocks.applyPresenzeScheduleBootstrap,
  createPresenzeCollaboratorScheduleAssignment: mocks.createPresenzeCollaboratorScheduleAssignment,
  createPresenzeScheduleRule: mocks.createPresenzeScheduleRule,
  createPresenzeScheduleTemplate: mocks.createPresenzeScheduleTemplate,
  deletePresenzeScheduleRule: mocks.deletePresenzeScheduleRule,
  deletePresenzeScheduleTemplate: mocks.deletePresenzeScheduleTemplate,
  getPresenzeScheduleBootstrapPreview: mocks.getPresenzeScheduleBootstrapPreview,
  getPresenzeBankHoursGuidanceConfig: mocks.getPresenzeBankHoursGuidanceConfig,
  listAllPresenzeCollaborators: mocks.listAllPresenzeCollaborators,
  listPresenzeBankHoursGuidanceConfigHistory: mocks.listPresenzeBankHoursGuidanceConfigHistory,
  listPresenzeScheduleTemplates: mocks.listPresenzeScheduleTemplates,
  updatePresenzeBankHoursGuidanceConfig: mocks.updatePresenzeBankHoursGuidanceConfig,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

type Rule = {
  label?: string | null;
  weekday: number | null;
  recurrence_kind: string;
  week_of_month?: number | null;
  start_time?: string;
  end_time?: string;
  season_start_month?: number | null;
  season_start_day?: number | null;
  season_end_month?: number | null;
  season_end_day?: number | null;
  ordinary_label?: string | null;
};

function rule(overrides: Rule, id = 0) {
  return {
    id,
    template_id: 1,
    label: null,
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
    ordinary_label: null,
    sort_order: 0,
    created_at: "2026-07-04T10:00:00Z",
    updated_at: "2026-07-04T10:00:00Z",
    ...overrides,
  };
}

function template(id: number, code: string, rules: ReturnType<typeof rule>[], extra: Record<string, unknown> = {}) {
  return {
    id,
    code,
    label: `Label ${code}`,
    company_code: null,
    is_active: true,
    valid_from: null,
    valid_to: null,
    notes: null,
    created_at: "2026-07-04T10:00:00Z",
    updated_at: "2026-07-04T10:00:00Z",
    rules,
    ...extra,
  };
}

function suggestion(id: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    collaborator_id: id,
    employee_code: id.toUpperCase(),
    collaborator_name: name,
    company_code: "53",
    dominant_schedule_code: null,
    schedule_codes: [],
    assigned_template_code: null,
    suggested_template_code: null,
    suggested_template_label: null,
    suggestion_confidence: "none",
    suggestion_reason: null,
    already_assigned: false,
    configuration_status: "unassigned",
    ...extra,
  };
}

function collaborator(id: string, extra: Record<string, unknown> = {}) {
  return { id, name: id, contract_kind: null, operai_group: null, ...extra };
}

const baseConfig = {
  allow_derived_profile: false,
  include_overtime_day: true,
  include_overtime_night: true,
  include_overtime_festive: true,
  include_overtime_festive_night: true,
  min_suggested_minutes: 60,
  updated_at: null,
  updated_by_user_id: null,
  updated_by_label: null,
};

const ruleTemplates = [
  template(1, "OPE0714_1E3SAB", [
    rule({ weekday: 4, recurrence_kind: "weekly", season_start_month: 6, season_start_day: 1, season_end_month: 9, season_end_day: 30, ordinary_label: "ORD" }, 1),
    rule({ weekday: 0, recurrence_kind: "weekly", season_start_month: 6, season_start_day: 1, season_end_month: 9, season_end_day: 30, ordinary_label: "ORD" }, 2),
    rule({ weekday: 1, recurrence_kind: "weekly", season_start_month: 6, season_start_day: 1, season_end_month: 9, season_end_day: 30, ordinary_label: "ORD" }, 3),
    rule({ weekday: 2, recurrence_kind: "weekly", season_start_month: 6, season_start_day: 1, season_end_month: 9, season_end_day: 30, ordinary_label: "ORD" }, 4),
    rule({ weekday: 3, recurrence_kind: "weekly", season_start_month: 6, season_start_day: 1, season_end_month: 9, season_end_day: 30, ordinary_label: "ORD" }, 5),
    rule({ weekday: 0, recurrence_kind: "weekly", start_time: "08:00:00", end_time: "09:00:00" }, 6),
    rule({ weekday: 2, recurrence_kind: "weekly", start_time: "08:00:00", end_time: "09:00:00" }, 7),
    rule({ weekday: 5, recurrence_kind: "weekly", start_time: "10:00:00", end_time: "11:00:00", season_start_month: 1, season_start_day: 2, season_end_month: 3 }, 8),
    rule({ weekday: null, recurrence_kind: "weekly", start_time: "12:00:00", end_time: "13:00:00", label: "Ogni giorno" }, 9),
    rule({ weekday: null, recurrence_kind: "weekly", start_time: "15:00:00", end_time: "16:00:00" }, 10),
    rule({ weekday: 1, recurrence_kind: "weekly", start_time: "15:00:00", end_time: "16:00:00" }, 11),
    rule({ weekday: 5, recurrence_kind: "first_weekday_of_month", start_time: "06:00:00", end_time: "12:00:00" }, 12),
    rule({ weekday: 5, recurrence_kind: "nth_weekday_of_month", week_of_month: 3, start_time: "06:30:00", end_time: "12:30:00" }, 13),
    rule({ weekday: 5, recurrence_kind: "nth_weekday_of_month", week_of_month: 1, start_time: "06:30:00", end_time: "12:30:00" }, 14),
    rule({ weekday: 5, recurrence_kind: "nth_weekday_of_month", week_of_month: null, start_time: "06:30:00", end_time: "12:30:00" }, 15),
    rule({ weekday: 2, recurrence_kind: "alternating_weeks", start_time: "14:30:00", end_time: "17:45:00" }, 16),
    rule({ weekday: 7, recurrence_kind: "weekly", start_time: "18:00:00", end_time: "19:00:00" }, 17),
  ]),
  template(2, "EMPTY", [], { company_code: "53", notes: "Nota template" }),
  template(3, "ORDER", [
    rule({ weekday: 3, recurrence_kind: "weekly", start_time: "20:00:00", end_time: "21:00:00" }, 31),
    rule({ weekday: null, recurrence_kind: "weekly", start_time: "20:00:00", end_time: "21:00:00" }, 32),
    rule({ weekday: null, recurrence_kind: "weekly", start_time: "21:00:00", end_time: "22:00:00" }, 33),
    rule({ weekday: 3, recurrence_kind: "weekly", start_time: "21:00:00", end_time: "22:00:00" }, 34),
    rule({ weekday: null, recurrence_kind: "weekly", start_time: "21:00:00", end_time: "22:00:00" }, 35),
    rule({ weekday: 6, recurrence_kind: "nth_weekday_of_month", week_of_month: null, start_time: "05:00:00", end_time: "06:00:00" }, 36),
    rule({ weekday: 6, recurrence_kind: "nth_weekday_of_month", week_of_month: 2, start_time: "05:00:00", end_time: "06:00:00" }, 37),
    rule({ weekday: 6, recurrence_kind: "nth_weekday_of_month", week_of_month: null, start_time: "05:00:00", end_time: "06:00:00" }, 38),
    rule({ weekday: 6, recurrence_kind: "nth_weekday_of_month", week_of_month: 2, start_time: "04:00:00", end_time: "05:00:00" }, 39),
    rule({ weekday: 6, recurrence_kind: "nth_weekday_of_month", week_of_month: null, start_time: "04:00:00", end_time: "05:00:00" }, 40),
  ]),
];

function preview(extra: Record<string, unknown> = {}) {
  return {
    detected_collaborators_total: 7,
    collaborators_with_suggestion_total: 5,
    collaborators_without_assignment_total: 4,
    profiles: [],
    presets: [],
    collaborator_suggestions: [],
    ...extra,
  };
}

function setupDefaults() {
  mocks.getStoredAccessToken.mockReturnValue("token");
  mocks.listPresenzeScheduleTemplates.mockResolvedValue([]);
  mocks.listAllPresenzeCollaborators.mockResolvedValue([]);
  mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue(preview());
  mocks.getPresenzeBankHoursGuidanceConfig.mockResolvedValue(baseConfig);
  mocks.listPresenzeBankHoursGuidanceConfigHistory.mockResolvedValue([]);
}

async function renderLoaded() {
  render(<PresenzeConfigurazionePage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Rivedi configurazione automatica" })).not.toBeDisabled());
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("Presenze configurazione page characterization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaults();
  });

  test("does not load anything without a stored token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<PresenzeConfigurazionePage />);
    expect(screen.getByRole("button", { name: "Rivedi configurazione automatica" })).toBeDisabled();
    expect(screen.getByText("Caricamento policy banca ore...")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(mocks.listPresenzeScheduleTemplates).not.toHaveBeenCalled();
  });

  test("shows the load error message for Error and non-Error failures", async () => {
    mocks.listPresenzeScheduleTemplates.mockRejectedValueOnce(new Error("Caricamento fallito"));
    const { unmount } = render(<PresenzeConfigurazionePage />);
    expect(await screen.findByText("Caricamento fallito")).toBeInTheDocument();
    unmount();

    mocks.listPresenzeScheduleTemplates.mockRejectedValueOnce("boom");
    render(<PresenzeConfigurazionePage />);
    expect(await screen.findByText("Errore caricamento configurazione giornaliere")).toBeInTheDocument();
  });

  test("renders default GAIA profiles, empty lists and summary counters", async () => {
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue(preview({ profiles: undefined }));
    await renderLoaded();

    expect(screen.getByText("operai_gaia · Profilo Operai")).toBeInTheDocument();
    expect(screen.getByText("impiegati_gaia · Profilo Impiegati")).toBeInTheDocument();
    expect(screen.getAllByText("Attivo")).toHaveLength(2);
    expect(screen.getByText("Nessun template INAZ salvato disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Nessun preset suggerito disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Nessun collaboratore trovato con i filtri correnti.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna revisione storica disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna modifica registrata")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("0 visibili")).toBeInTheDocument();
    expect(screen.getByText("Opzioni avanzate").closest("details")).toHaveAttribute("open");
    expect(screen.queryByRole("button", { name: /Non impostato/ })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Template" })).toHaveValue("");
  });

  test("renders compact rule labels for INAZ templates and the advanced rule list", async () => {
    mocks.listPresenzeScheduleTemplates.mockResolvedValue(ruleTemplates);
    await renderLoaded();

    const expected = [
      "Lun-Ven 07:00-14:00",
      "Lun, Mer 08:00-09:00",
      "Sab 10:00-11:00",
      "Tutti i giorni 12:00-13:00",
      "Mar 15:00-16:00",
      "1° Sab 06:00-12:00",
      "1° e 3° Sab 06:30-12:30",
      "Mer alternato 14:30-17:45",
      "Giorno 7 18:00-19:00",
      "Gio 20:00-21:00",
      "Gio 21:00-22:00",
      "2° Dom 05:00-06:00",
      "2° Dom 04:00-05:00",
    ];
    for (const label of expected) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText("· Lun-Ven · 07:00 - 14:00 · Periodo 01/06-30/09 · Codice ORD")).toBeInTheDocument();
    expect(screen.getByText("· Sab · 10:00 - 11:00")).toBeInTheDocument();
    expect(screen.getAllByText("Globale").length).toBeGreaterThan(0);
    expect(screen.getAllByText("53 · Nota template").length).toBe(2);
    expect(
      screen.getByText("Template senza regole orarie fisse: il comportamento operativo viene completato da configurazioni applicative dedicate."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nessuna regola per questo template.")).toBeInTheDocument();
    expect(screen.getByText("3 disponibili")).toBeInTheDocument();
    expect(screen.getByText("Ogni giorno · 12:00:00 / 13:00:00")).toBeInTheDocument();
    expect(screen.getByText("weekly · 07:00:00 / 14:00:00 · weekday 4 · Periodo 01/06-30/09")).toBeInTheDocument();
    expect(screen.getByText("weekly · 15:00:00 / 16:00:00")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Template" })).toHaveValue("1");
    expect(screen.getByText("Opzioni avanzate").closest("details")).toHaveAttribute("open");
  });

  test("renders detected presets with descriptions and status", async () => {
    const presetRules = [rule({ weekday: 0, recurrence_kind: "weekly" }), rule({ weekday: 1, recurrence_kind: "weekly" })];
    const presets = ["OPE0714_1E3SAB", "imp1_std", "IMP1_RIENTRO", "OPE0736_STD", "CUSTOM"].map((code, index) => ({
      preset_key: `p-${index}`,
      template_code: code,
      template_label: `Etichetta ${code}`,
      template_notes: `Note ${code}`,
      source_schedule_codes: [code, "X"],
      detected_records_count: 10 + index,
      detected_collaborators_count: 20 + index,
      already_exists: index % 2 === 0,
      rules: index === 0 ? presetRules : [],
    }));
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue(preview({ presets }));
    await renderLoaded();

    expect(screen.getByText("Operai 7:00-14:00, con fascia estiva 5:30-12:30 dal 01/06 al 30/09 e 1°/3° sabato dedicati.")).toBeInTheDocument();
    expect(screen.getByText("Impiegati con orario continuato 7:35-14:00 dal lunedi al venerdi.")).toBeInTheDocument();
    expect(screen.getByText("Impiegati 7:35-14:00 con rientro pomeridiano il lunedi 14:30-17:45.")).toBeInTheDocument();
    expect(screen.getByText("Operai 6:20-13:56 dal lunedi al venerdi.")).toBeInTheDocument();
    expect(screen.getByText("Etichetta CUSTOM")).toBeInTheDocument();
    expect(screen.getAllByText("Gia presente")).toHaveLength(3);
    expect(screen.getAllByText("Da creare")).toHaveLength(2);
    expect(screen.getByText("codici: CUSTOM, X")).toBeInTheDocument();
    expect(screen.getByText("record rilevati: 14")).toBeInTheDocument();
    expect(screen.getByText("collaboratori: 24")).toBeInTheDocument();
    expect(screen.getByText("Lun-Mar 07:00-14:00")).toBeInTheDocument();
    expect(screen.getByText("Template suggeriti").nextElementSibling).toHaveTextContent("5");
    expect(screen.getByText("Opzioni avanzate").closest("details")).not.toHaveAttribute("open");
  });

  test("renders collaborator suggestions with workflow states, profiles, filters and search", async () => {
    mocks.listAllPresenzeCollaborators.mockResolvedValue([
      collaborator("c-op", { contract_kind: "operaio", operai_group: "agrario" }),
      collaborator("c-imp", { contract_kind: "impiegato", operai_group: "catasto_magazzino" }),
    ]);
    const suggestions = [
      suggestion("c-op", "ROSSI MARIO", {
        already_assigned: true,
        configuration_status: "legacy_review",
        assigned_template_code: "OP_5.3_12.3",
        suggested_template_code: "OPE0714_1E3SAB",
        schedule_codes: ["A", "B"],
        dominant_schedule_code: "A",
        configuration_notes: ["Nota legacy"],
        suggestion_reason: "Motivo nascosto",
      }),
      suggestion("c-imp", "BIANCHI ANNA", {
        already_assigned: true,
        configuration_status: "current",
        suggested_template_code: "IMP1_STD",
      }),
      suggestion("c-3", "VERDI LUCA", { already_assigned: true, configuration_status: undefined }),
      suggestion("c-4", "NERI PAOLO", {
        suggested_template_code: "IMP1_RIENTRO",
        suggested_template_label: "Rientro",
        suggestion_confidence: "high",
        suggestion_reason: "Motivo alto",
      }),
      suggestion("c-5", "GIALLI ELSA", { suggested_template_code: "OPE0736_STD", suggestion_confidence: "medium" }),
      suggestion("c-6", "BLU ADA", { suggested_template_code: "XYZ", suggestion_confidence: "low" }),
      suggestion("c-7", "VIOLA ELIO", { suggested_template_code: "XYZ", suggestion_confidence: "none" }),
      suggestion("c-8", "ARANCIO ADA", {}),
      suggestion("c-9", "ARANCIO ADA", { employee_code: "A0" }),
      suggestion("c-10", "ARANCIO BRUNO", { already_assigned: true, configuration_status: "unassigned" }),
    ];
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue(preview({ collaborator_suggestions: suggestions }));
    await renderLoaded();

    expect(screen.getByText("10 visibili")).toBeInTheDocument();
    const cardNames = screen.getAllByText(/ · [A-Z]+ [A-Z]+$/).map((node) => node.textContent);
    expect(cardNames).toEqual([
      "A0 · ARANCIO ADA",
      "C-8 · ARANCIO ADA",
      "C-10 · ARANCIO BRUNO",
      "C-IMP · BIANCHI ANNA",
      "C-6 · BLU ADA",
      "C-5 · GIALLI ELSA",
      "C-4 · NERI PAOLO",
      "C-OP · ROSSI MARIO",
      "C-3 · VERDI LUCA",
      "C-7 · VIOLA ELIO",
    ]);

    const card = (code: string) => screen.getByText(new RegExp(`^${code} · `)).closest("article") as HTMLElement;
    expect(within(card("C-OP")).getByText("Da impostare")).toHaveClass("bg-amber-50");
    expect(within(card("C-OP")).getByText("Agrario")).toBeInTheDocument();
    expect(within(card("C-OP")).getByText("Operai GAIA")).toBeInTheDocument();
    expect(card("C-OP")).toHaveTextContent("Template assegnato: OP_5.3_12.3 · suggerito ora: OPE0714_1E3SAB");
    expect(card("C-OP")).toHaveTextContent("Codici osservati: A, B · dominante: A");
    expect(within(card("C-OP")).getByText("• Nota legacy")).toBeInTheDocument();
    expect(within(card("C-OP")).queryByText("Motivo nascosto")).not.toBeInTheDocument();
    expect(within(card("C-IMP")).getByText("Allineato GAIA")).toHaveClass("bg-emerald-50");
    expect(within(card("C-IMP")).getByText("Catasto / magazzino")).toBeInTheDocument();
    expect(within(card("C-IMP")).getByText("Impiegati GAIA")).toBeInTheDocument();
    expect(card("C-IMP")).toHaveTextContent("Template assegnato: IMP1_STD · risolto da proposta corrente");
    expect(within(card("C-3")).getByText("Configurato")).toHaveClass("bg-gray-100");
    expect(card("C-3")).toHaveTextContent("Template assegnato: n/d");
    expect(card("C-3")).toHaveTextContent("Codici osservati: nessuno · dominante: n/d");
    expect(within(card("C-10")).getByText("Configurato")).toBeInTheDocument();
    expect(within(card("C-4")).getByText("Pronto")).toHaveClass("bg-sky-50");
    expect(card("C-4")).toHaveTextContent("Proposta: Rientro (IMP1_RIENTRO)");
    expect(within(card("C-4")).getByText("Motivo alto")).toBeInTheDocument();
    expect(within(card("C-4")).getByText("Impiegati GAIA")).toBeInTheDocument();
    expect(within(card("C-4")).getByText("Non impostato")).toBeInTheDocument();
    expect(within(card("C-4")).getByRole("button", { name: "Assegna template" })).toBeInTheDocument();
    expect(within(card("C-4")).queryByText(/Confidenza/)).not.toBeInTheDocument();
    expect(within(card("C-5")).getByText("Da confermare")).toHaveClass("bg-amber-50");
    expect(within(card("C-5")).getByText("Confidenza Media")).toBeInTheDocument();
    expect(within(card("C-5")).getByText("Operai GAIA")).toBeInTheDocument();
    expect(within(card("C-5")).getByRole("button", { name: "Conferma template" })).toBeInTheDocument();
    expect(within(card("C-6")).getByText("Confidenza Bassa")).toBeInTheDocument();
    expect(within(card("C-7")).getByText("Confidenza Assente")).toBeInTheDocument();
    expect(within(card("C-8")).getByText("Da verificare")).toHaveClass("bg-gray-100");
    expect(card("C-8")).toHaveTextContent("Nessun template suggerito dai codici osservati.");
    expect(within(card("C-8")).queryByRole("button")).not.toBeInTheDocument();

    const counter = (label: string) => screen.getAllByText(label).find((node) => node.tagName === "P")?.nextElementSibling;
    expect(counter("Assegnabili subito")).toHaveTextContent("1");
    expect(counter("Già assegnati")).toHaveTextContent("4");
    expect(counter("Allineati GAIA")).toHaveTextContent("1");
    expect(counter("Legacy")).toHaveTextContent("1");
    expect(counter("Da impostare")).toHaveTextContent("2");
    expect(counter("Da confermare")).toHaveTextContent("2");
    expect(counter("Da verificare")).toHaveTextContent("3");
    expect(counter("Allineati")).toHaveTextContent("1");

    expect(screen.getByRole("button", { name: "Tutti 10" })).toHaveClass("bg-gray-900");
    fireEvent.click(screen.getByRole("button", { name: "Operai GAIA 2" }));
    expect(screen.getByRole("button", { name: "Operai GAIA 2" })).toHaveClass("bg-emerald-700");
    expect(screen.getByText("2 visibili")).toBeInTheDocument();
    expect(screen.getByText(/Profilo: Operai GAIA\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Impiegati GAIA 2" }));
    expect(screen.getByRole("button", { name: "Impiegati GAIA 2" })).toHaveClass("bg-sky-700");
    expect(screen.getByText("2 visibili")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Non impostato 6" }));
    expect(screen.getByRole("button", { name: "Non impostato 6" })).toHaveClass("bg-amber-600");
    expect(screen.getByText("6 visibili")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tutti 10" }));

    const search = screen.getByLabelText(/Cerca collaboratore o codice orario/i);
    fireEvent.change(search, { target: { value: "  rientro " } });
    expect(screen.getByText("1 visibili")).toBeInTheDocument();
    expect(screen.getByText(/Ricerca: " rientro "\./)).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "op_5.3" } });
    expect(screen.getByText("1 visibili")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "nessuno-match" } });
    expect(screen.getByText("Nessun collaboratore trovato con i filtri correnti.")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "   " } });
    expect(screen.getByText("10 visibili")).toBeInTheDocument();
  });

  test("assigns a suggested template and handles missing templates, failures and missing token", async () => {
    mocks.listPresenzeScheduleTemplates.mockResolvedValue([template(5, "IMP1_RIENTRO", [])]);
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue(
      preview({
        collaborator_suggestions: [
          suggestion("c-1", "ALFA UNO", { suggested_template_code: " imp1_rientro ", suggestion_confidence: "high", schedule_codes: ["IMP1", "RIENTRO"] }),
          suggestion("c-2", "BETA DUE", { suggested_template_code: "MISSING", suggestion_confidence: "medium" }),
        ],
      }),
    );
    await renderLoaded();

    const pending = deferred<unknown>();
    mocks.createPresenzeCollaboratorScheduleAssignment.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Assegna template" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    await act(async () => {
      pending.resolve({});
    });
    expect(await screen.findByText("Template IMP1_RIENTRO assegnato a ALFA UNO.")).toBeInTheDocument();
    expect(mocks.createPresenzeCollaboratorScheduleAssignment).toHaveBeenCalledWith("token", "c-1", {
      template_id: 5,
      notes: "Assegnazione guidata da schedule code giornaliere: IMP1, RIENTRO",
    });
    expect(mocks.listPresenzeScheduleTemplates).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Conferma template" }));
    expect(await screen.findByText('Il template MISSING non esiste ancora. Usa prima "Configura automaticamente".')).toBeInTheDocument();

    mocks.createPresenzeCollaboratorScheduleAssignment.mockRejectedValueOnce(new Error("Assegnazione rifiutata"));
    fireEvent.click(screen.getByRole("button", { name: "Assegna template" }));
    expect(await screen.findByText("Assegnazione rifiutata")).toBeInTheDocument();

    mocks.createPresenzeCollaboratorScheduleAssignment.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Assegna template" }));
    expect(await screen.findByText("Errore assegnazione template")).toBeInTheDocument();

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Assegna template" }));
    expect(mocks.createPresenzeCollaboratorScheduleAssignment).toHaveBeenCalledTimes(3);
  });

  test("runs the bootstrap confirmation and result modal", async () => {
    mocks.getPresenzeScheduleBootstrapPreview.mockResolvedValue(
      preview({ collaborator_suggestions: [suggestion("c-1", "ALFA UNO", { suggested_template_code: "X", suggestion_confidence: "high" })] }),
    );
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Rivedi configurazione automatica" }));
    expect(screen.getByText("Conferma configurazione automatica")).toBeInTheDocument();
    expect(screen.queryByText(/non ci sono nuovi collaboratori assegnabili/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Conferma configurazione automatica")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rivedi configurazione automatica" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Chiudi" })[0]);
    expect(screen.queryByText("Conferma configurazione automatica")).not.toBeInTheDocument();

    const pending = deferred<unknown>();
    mocks.applyPresenzeScheduleBootstrap.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Rivedi configurazione automatica" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma e configura" }));
    expect(await screen.findAllByRole("button", { name: "Configurazione in corso..." })).toHaveLength(2);
    await act(async () => {
      pending.resolve({
        created_templates: 0,
        created_assignments: 0,
        skipped_existing_templates: 2,
        skipped_existing_assignments: 3,
        template_codes: [],
        assigned_employee_codes: [],
      });
    });
    expect(await screen.findByText("Risultato configurazione automatica")).toBeInTheDocument();
    expect(screen.getByText("Configurazione base completata: 0 template creati, 0 assegnazioni applicate.")).toBeInTheDocument();
    expect(screen.getByText("Nessun nuovo template.")).toBeInTheDocument();
    expect(
      screen.getByText("Nessuna nuova assegnazione automatica: i collaboratori risultano già coperti o non hanno proposta alta applicabile."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ho capito" }));
    expect(screen.queryByText("Risultato configurazione automatica")).not.toBeInTheDocument();

    mocks.applyPresenzeScheduleBootstrap.mockRejectedValueOnce(new Error("Bootstrap fallito"));
    fireEvent.click(screen.getByRole("button", { name: "Rivedi configurazione automatica" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma e configura" }));
    expect(await screen.findByText("Bootstrap fallito")).toBeInTheDocument();

    mocks.applyPresenzeScheduleBootstrap.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Conferma e configura" }));
    expect(await screen.findByText("Errore durante il bootstrap della configurazione")).toBeInTheDocument();

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Conferma e configura" }));
    expect(mocks.applyPresenzeScheduleBootstrap).toHaveBeenCalledTimes(3);
  });

  test("shows the empty-assignable warning in the confirmation modal", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Rivedi configurazione automatica" }));
    expect(
      screen.getByText(
        "In questo momento non ci sono nuovi collaboratori assegnabili automaticamente: risultano già coperti oppure richiedono conferma manuale.",
      ),
    ).toBeInTheDocument();
  });

  test("edits and saves the bank hours guidance policy", async () => {
    mocks.getPresenzeBankHoursGuidanceConfig.mockResolvedValue({
      ...baseConfig,
      updated_at: "2026-06-24T19:10:00Z",
      updated_by_label: null,
    });
    mocks.listPresenzeBankHoursGuidanceConfigHistory.mockResolvedValue([
      {
        id: 1,
        allow_derived_profile: true,
        include_overtime_day: true,
        include_overtime_night: false,
        include_overtime_festive: true,
        include_overtime_festive_night: false,
        min_suggested_minutes: 90,
        changed_at: "2026-06-24T19:10:00Z",
        changed_by_user_id: 1,
        changed_by_label: null,
      },
      {
        id: 2,
        allow_derived_profile: false,
        include_overtime_day: false,
        include_overtime_night: true,
        include_overtime_festive: false,
        include_overtime_festive_night: true,
        min_suggested_minutes: 30,
        changed_at: "2026-06-20T08:00:00Z",
        changed_by_user_id: 2,
        changed_by_label: "admin",
      },
    ]);
    await renderLoaded();

    const updatedAt = new Date("2026-06-24T19:10:00Z").toLocaleString("it-IT");
    expect(screen.getByText(`${updatedAt} · Utente sconosciuto`)).toBeInTheDocument();
    expect(screen.getByText(`Utente sconosciuto · ${updatedAt}`)).toBeInTheDocument();
    expect(screen.getByText(`admin · ${new Date("2026-06-20T08:00:00Z").toLocaleString("it-IT")}`)).toBeInTheDocument();
    expect(screen.getByText("Profilo derivato abilitato · soglia 90 min")).toBeInTheDocument();
    expect(screen.getByText("Profilo derivato disabilitato · soglia 30 min")).toBeInTheDocument();
    const revisionBadges = (index: number) =>
      within(screen.getAllByRole("article").filter((node) => node.textContent?.includes("Profilo derivato"))[index]);
    expect(revisionBadges(0).getByText("Diurno")).toHaveClass("bg-emerald-100");
    expect(revisionBadges(0).getByText("Notturno")).toHaveClass("bg-gray-200");
    expect(revisionBadges(0).getByText("Festivo")).toHaveClass("bg-emerald-100");
    expect(revisionBadges(0).getByText("Festivo notturno")).toHaveClass("bg-gray-200");
    expect(revisionBadges(1).getByText("Diurno")).toHaveClass("bg-gray-200");
    expect(revisionBadges(1).getByText("Notturno")).toHaveClass("bg-emerald-100");
    expect(revisionBadges(1).getByText("Festivo")).toHaveClass("bg-gray-200");
    expect(revisionBadges(1).getByText("Festivo notturno")).toHaveClass("bg-emerald-100");

    const checkboxes = (screen.getAllByRole("checkbox") as HTMLInputElement[]).slice(0, 5);
    expect(checkboxes.map((checkbox) => checkbox.closest("label")?.querySelector("span span")?.textContent)).toEqual([
      "Consenti profilo derivato",
      "Straordinario diurno",
      "Straordinario notturno",
      "Straordinario festivo",
      "Straordinario festivo notturno",
    ]);
    expect(checkboxes.map((checkbox) => checkbox.checked)).toEqual([false, true, true, true, true]);
    checkboxes.forEach((checkbox) => fireEvent.click(checkbox));
    expect(checkboxes.map((checkbox) => checkbox.checked)).toEqual([true, false, false, false, false]);
    const threshold = screen.getByLabelText(/Soglia minima proposta/i) as HTMLInputElement;
    fireEvent.change(threshold, { target: { value: "" } });
    expect(threshold.value).toBe("0");

    const pending = deferred<unknown>();
    mocks.updatePresenzeBankHoursGuidanceConfig.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Salva policy banca ore" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    await act(async () => {
      pending.resolve({ ...baseConfig, min_suggested_minutes: 0 });
    });
    expect(await screen.findByText("Policy banca ore aggiornata.")).toBeInTheDocument();
    expect(mocks.updatePresenzeBankHoursGuidanceConfig).toHaveBeenCalledWith("token", {
      allow_derived_profile: true,
      include_overtime_day: false,
      include_overtime_night: false,
      include_overtime_festive: false,
      include_overtime_festive_night: false,
      min_suggested_minutes: 0,
    });
    expect(mocks.listPresenzeBankHoursGuidanceConfigHistory).toHaveBeenCalledTimes(2);

    fireEvent.change(screen.getByLabelText(/Soglia minima proposta/i), { target: { value: "45" } });
    expect(screen.getByLabelText(/Soglia minima proposta/i)).toHaveValue(45);
    mocks.updatePresenzeBankHoursGuidanceConfig.mockResolvedValueOnce({ ...baseConfig, min_suggested_minutes: 45 });
    fireEvent.click(screen.getByRole("button", { name: "Salva policy banca ore" }));
    await waitFor(() =>
      expect(mocks.updatePresenzeBankHoursGuidanceConfig).toHaveBeenLastCalledWith("token", expect.objectContaining({ min_suggested_minutes: 45 })),
    );

    mocks.updatePresenzeBankHoursGuidanceConfig.mockRejectedValueOnce(new Error("Salvataggio negato"));
    fireEvent.click(screen.getByRole("button", { name: "Salva policy banca ore" }));
    expect(await screen.findByText("Salvataggio negato")).toBeInTheDocument();

    mocks.updatePresenzeBankHoursGuidanceConfig.mockRejectedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Salva policy banca ore" }));
    expect(await screen.findByText("Errore salvataggio policy banca ore")).toBeInTheDocument();

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Salva policy banca ore" }));
    expect(mocks.updatePresenzeBankHoursGuidanceConfig).toHaveBeenCalledTimes(4);
  });

  test("creates templates and rules from the advanced form", async () => {
    mocks.listPresenzeScheduleTemplates.mockResolvedValue([template(3, "T3", [])]);
    await renderLoaded();

    fireEvent.change(screen.getByLabelText("Codice template"), { target: { value: "NEW" } });
    fireEvent.change(screen.getByLabelText("Etichetta"), { target: { value: "Nuovo" } });
    fireEvent.change(screen.getByLabelText("Company code"), { target: { value: "" } });
    mocks.createPresenzeScheduleTemplate.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Crea template" }));
    expect(await screen.findByText("Template orario creato.")).toBeInTheDocument();
    expect(mocks.createPresenzeScheduleTemplate).toHaveBeenCalledWith("token", { code: "NEW", label: "Nuovo", company_code: null, is_active: true });
    expect(screen.getByLabelText("Codice template")).toHaveValue("");
    expect(screen.getByLabelText("Company code")).toHaveValue("53");

    mocks.createPresenzeScheduleTemplate.mockRejectedValueOnce(new Error("Codice duplicato"));
    fireEvent.click(screen.getByRole("button", { name: "Crea template" }));
    expect(await screen.findByText("Codice duplicato")).toBeInTheDocument();
    expect(mocks.createPresenzeScheduleTemplate).toHaveBeenLastCalledWith("token", { code: "", label: "", company_code: "53", is_active: true });
    mocks.createPresenzeScheduleTemplate.mockRejectedValueOnce(1);
    fireEvent.click(screen.getByRole("button", { name: "Crea template" }));
    expect(await screen.findByText("Errore creazione template")).toBeInTheDocument();

    mocks.createPresenzeScheduleRule.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(await screen.findByText("Regola oraria aggiunta.")).toBeInTheDocument();
    expect(mocks.createPresenzeScheduleRule).toHaveBeenLastCalledWith("token", 3, {
      label: null,
      weekday: null,
      recurrence_kind: "weekly",
      week_of_month: null,
      interval_weeks: null,
      anchor_date: null,
      start_time: "07:00",
      end_time: "14:00",
      season_start_month: null,
      season_start_day: null,
      season_end_month: null,
      season_end_day: null,
      applies_on_holiday: false,
      ordinary_label: null,
    });

    fireEvent.change(screen.getByLabelText("Dalle"), { target: { value: "05:30" } });
    fireEvent.change(screen.getByLabelText("Alle"), { target: { value: "12:30" } });
    fireEvent.change(screen.getByLabelText("Weekday"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Recurrence"), { target: { value: "nth_weekday_of_month" } });
    fireEvent.change(screen.getByLabelText("Week of month"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Interval weeks"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Anchor"), { target: { value: "2026-01-05" } });
    fireEvent.change(screen.getByLabelText("Label regola"), { target: { value: "Sabato" } });
    fireEvent.change(screen.getByLabelText("Ordinary label"), { target: { value: "OSAB" } });
    const [startMonth, endMonth, startDay, endDay] = ["MM", "DD"].flatMap((placeholder) => screen.getAllByPlaceholderText(placeholder));
    fireEvent.change(startMonth, { target: { value: "6" } });
    fireEvent.change(endMonth, { target: { value: "9" } });
    fireEvent.change(startDay, { target: { value: "1" } });
    fireEvent.change(endDay, { target: { value: "30" } });
    fireEvent.click(screen.getByLabelText("Valida anche nei festivi"));
    mocks.createPresenzeScheduleRule.mockRejectedValueOnce(new Error("Regola non valida"));
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(await screen.findByText("Regola non valida")).toBeInTheDocument();
    expect(mocks.createPresenzeScheduleRule).toHaveBeenLastCalledWith("token", 3, {
      label: "Sabato",
      weekday: 5,
      recurrence_kind: "nth_weekday_of_month",
      week_of_month: 3,
      interval_weeks: 2,
      anchor_date: "2026-01-05",
      start_time: "05:30",
      end_time: "12:30",
      season_start_month: 6,
      season_start_day: 1,
      season_end_month: 9,
      season_end_day: 30,
      applies_on_holiday: true,
      ordinary_label: "OSAB",
    });
    mocks.createPresenzeScheduleRule.mockRejectedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(await screen.findByText("Errore creazione regola")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(mocks.createPresenzeScheduleRule).toHaveBeenCalledTimes(3);

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Crea template" }));
    expect(mocks.createPresenzeScheduleTemplate).toHaveBeenCalledTimes(3);
  });

  test("deletes templates and rules from the advanced list", async () => {
    mocks.listPresenzeScheduleTemplates.mockResolvedValue([template(4, "T4", [rule({ weekday: 1, recurrence_kind: "weekly", label: "Regola T4" }, 41)])]);
    await renderLoaded();
    expect(screen.getByRole("combobox", { name: "Template" })).toHaveValue("4");

    mocks.deletePresenzeScheduleRule.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.listPresenzeScheduleTemplates).toHaveBeenCalledTimes(2));
    expect(mocks.deletePresenzeScheduleRule).toHaveBeenCalledWith("token", 41);
    expect(screen.getByRole("combobox", { name: "Template" })).toHaveValue("4");

    mocks.deletePresenzeScheduleRule.mockRejectedValueOnce(new Error("Regola bloccata"));
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Regola bloccata")).toBeInTheDocument();
    mocks.deletePresenzeScheduleRule.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Errore eliminazione regola")).toBeInTheDocument();

    mocks.deletePresenzeScheduleTemplate.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Elimina template" }));
    await waitFor(() => expect(mocks.deletePresenzeScheduleTemplate).toHaveBeenCalledWith("token", 4));
    mocks.deletePresenzeScheduleTemplate.mockRejectedValueOnce(new Error("Template in uso"));
    fireEvent.click(screen.getByRole("button", { name: "Elimina template" }));
    expect(await screen.findByText("Template in uso")).toBeInTheDocument();
    mocks.deletePresenzeScheduleTemplate.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Elimina template" }));
    expect(await screen.findByText("Errore eliminazione template")).toBeInTheDocument();

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    fireEvent.click(screen.getByRole("button", { name: "Elimina template" }));
    expect(mocks.deletePresenzeScheduleRule).toHaveBeenCalledTimes(3);
    expect(mocks.deletePresenzeScheduleTemplate).toHaveBeenCalledTimes(3);
  });
});
