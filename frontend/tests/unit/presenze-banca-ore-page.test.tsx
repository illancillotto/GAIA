import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeBankHoursPage from "@/app/presenze/banca-ore/page";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getPresenzeBankHoursDashboard: vi.fn(),
  getPresenzeBankHoursCollaboratorDetail: vi.fn(),
  createPresenzeBankHoursAdjustment: vi.fn(),
  updatePresenzeBankHoursAdjustment: vi.fn(),
  reviewPresenzeBankHoursAdjustment: vi.fn(),
  deletePresenzeBankHoursAdjustment: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getPresenzeBankHoursDashboard: mocks.getPresenzeBankHoursDashboard,
  getPresenzeBankHoursCollaboratorDetail: mocks.getPresenzeBankHoursCollaboratorDetail,
  createPresenzeBankHoursAdjustment: mocks.createPresenzeBankHoursAdjustment,
  updatePresenzeBankHoursAdjustment: mocks.updatePresenzeBankHoursAdjustment,
  reviewPresenzeBankHoursAdjustment: mocks.reviewPresenzeBankHoursAdjustment,
  deletePresenzeBankHoursAdjustment: mocks.deletePresenzeBankHoursAdjustment,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

type Overrides = Record<string, unknown>;

function buildItem(overrides: Overrides = {}) {
  return {
    collaborator_id: "collab-1",
    employee_code: "1854",
    collaborator_name: "AMADU SALVATORE",
    company_code: "53",
    application_user_id: null,
    contract_kind: "operaio",
    standard_daily_minutes: 420,
    contract_profile_source: "explicit",
    imported_prev_balance_minutes: 600,
    imported_accrued_minutes: 180,
    imported_used_minutes: 60,
    imported_balance_minutes: 720,
    approved_adjustment_minutes: -120,
    effective_balance_minutes: 600,
    available_debit_minutes: 600,
    available_debit_days: 1.43,
    liquidation_minutes_total: 120,
    manual_adjustment_count: 1,
    pending_adjustment_count: 1,
    latest_snapshot_period_start: "2026-05-01",
    latest_snapshot_period_end: "2026-05-31",
    last_adjustment_date: "2026-05-20",
    last_adjustment_status: "pending",
    ...overrides,
  };
}

function buildDashboard(items: unknown[] = [buildItem()]) {
  return {
    date_from: "2026-01-01",
    date_to: "2026-12-31",
    collaborators_total: items.length,
    imported_balance_total_minutes: 720,
    approved_adjustment_total_minutes: -120,
    effective_balance_total_minutes: 600,
    liquidation_total_minutes: 120,
    pending_adjustments_total: 1,
    negative_balance_total: 0,
    items,
  };
}

function buildGuidance(overrides: Overrides = {}) {
  return {
    allow_derived_profile: false,
    included_overtime_buckets: ["overtime_day", "overtime_night", "overtime_festive", "overtime_festive_night"],
    min_suggested_minutes: 60,
    available_minutes: 600,
    candidate_minutes_from_overtime: 120,
    suggested_minutes: 120,
    suggested_days: 0.29,
    liquidable_minutes: 120,
    keep_in_bank_minutes: 480,
    review_minutes: 0,
    requires_profile_review: false,
    reason_code: "ok",
    notes: ["La proposta usa il minore tra saldo banca ore disponibile e straordinario del periodo classificato dal motore CCNL."],
    ...overrides,
  };
}

function buildAdjustment(overrides: Overrides = {}) {
  return {
    id: "adj-1",
    collaborator_id: "collab-1",
    adjustment_date: "2026-05-20",
    delta_minutes: -120,
    kind: "liquidation",
    approval_status: "pending",
    reason: "Liquidazione straordinario",
    note: null,
    approval_note: null,
    created_by_user_id: 1,
    updated_by_user_id: 1,
    reviewed_by_user_id: null,
    created_by_label: "Admin",
    updated_by_label: "Admin",
    reviewed_by_label: null,
    created_at: "2026-06-24T10:00:00Z",
    updated_at: "2026-06-24T10:00:00Z",
    reviewed_at: null,
    ...overrides,
  };
}

function buildDetail(overrides: Overrides = {}) {
  return {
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
      standard_daily_minutes: 420,
      is_active: true,
      last_seen_at: "2026-06-24T10:00:00Z",
      created_at: "2026-06-24T10:00:00Z",
      updated_at: "2026-06-24T10:00:00Z",
    },
    contract_profile_source: "explicit",
    date_from: "2026-01-01",
    date_to: "2026-12-31",
    imported_balance_minutes: 720,
    approved_adjustment_minutes: -120,
    effective_balance_minutes: 600,
    available_debit_minutes: 600,
    available_debit_days: 1.43,
    compensation_summary: {
      records_total: 1,
      worked_days_total: 1,
      night_minutes_total: 240,
      festive_minutes_total: 0,
      festive_night_minutes_total: 0,
      ordinary_night_minutes_total: 240,
      overtime_day_minutes_total: 120,
      overtime_night_minutes_total: 0,
      overtime_festive_minutes_total: 0,
      overtime_festive_night_minutes_total: 0,
      shift_festive_day_minutes_total: 0,
      shift_night_minutes_total: 0,
      shift_festive_night_minutes_total: 0,
      night_shift_days_total: 1,
      max_monthly_night_shift_count: 1,
      ordinary_night_bonus_threshold_met: false,
      ordinary_night_bonus_rate: 10,
    },
    liquidation_guidance: buildGuidance(),
    snapshots: [
      {
        collaborator_id: "collab-1",
        period_start: "2026-05-01",
        period_end: "2026-05-31",
        description: "Banca ore CBO",
        residuo_prec_minutes: 600,
        spettante_minutes: 180,
        fruito_minutes: 60,
        saldo_minutes: 720,
        saldo_totale_minutes: 720,
        source_job_id: null,
      },
    ],
    adjustments: [],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

// La guardia `suggestedMinutes <= 0` di applyLiquidationGuidance e difensiva: il bottone
// "Proponi liquidazione" e disabilitato in quel caso, quindi dalla UI non si raggiunge.
// La caratterizziamo invocando l'onClick registrato da React sul bottone disabilitato
// (internals `__reactProps$`, stessa tecnica di network-firewalls-page e presenze-sync-workspace):
// se React cambia la chiave il test fallisce con un TypeError evidente, non con un falso positivo.
function invokeReactOnClick(element: HTMLElement) {
  const propsKey = Object.keys(element).find((key) => key.startsWith("__reactProps$"));
  const props = (element as unknown as Record<string, { onClick?: () => unknown }>)[propsKey!];
  return props.onClick!();
}

async function renderLoaded() {
  render(<PresenzeBankHoursPage />);
  expect(await screen.findByText("Saldo importato giornaliere")).toBeInTheDocument();
}

function adjustmentCard(reason: string): HTMLElement {
  return screen.getByText(reason).closest("div.rounded-2xl") as HTMLElement;
}

describe("Presenze banca ore page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getPresenzeBankHoursDashboard.mockResolvedValue(buildDashboard());
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(buildDetail());
    mocks.createPresenzeBankHoursAdjustment.mockResolvedValue(buildAdjustment());
    mocks.updatePresenzeBankHoursAdjustment.mockResolvedValue(buildAdjustment());
    mocks.reviewPresenzeBankHoursAdjustment.mockResolvedValue(buildAdjustment({ approval_status: "approved" }));
    mocks.deletePresenzeBankHoursAdjustment.mockResolvedValue(undefined);
  });

  test("renders dashboard and creates a pending liquidation from guidance", async () => {
    render(<PresenzeBankHoursPage />);

    expect(await screen.findByText("Controllo banca ore")).toBeInTheDocument();
    expect(await screen.findByText("AMADU SALVATORE")).toBeInTheDocument();
    expect(await screen.findByText("Disponibile a scarico")).toBeInTheDocument();
    expect(await screen.findAllByText("Operaio")).toHaveLength(2);
    expect(await screen.findByText("1.43 gg")).toBeInTheDocument();
    expect(await screen.findByText("Quadro CCNL periodo")).toBeInTheDocument();
    expect(await screen.findByText("Bonus Art. 82")).toBeInTheDocument();
    expect(await screen.findByText("10%")).toBeInTheDocument();
    expect(await screen.findByText("Proponi liquidazione")).toBeInTheDocument();
    expect(await screen.findByText("Resta in banca ore")).toBeInTheDocument();
    expect(await screen.findByText("Da revisione HR")).toBeInTheDocument();
    expect(await screen.findByText(/Profilo derivato liquidabile:/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Proponi liquidazione/i }));
    fireEvent.click(screen.getByRole("button", { name: /Crea movimento/i }));

    await waitFor(() => {
      expect(mocks.createPresenzeBankHoursAdjustment).toHaveBeenCalledWith(
        "token",
        expect.objectContaining({
          collaborator_id: "collab-1",
          delta_minutes: -120,
          kind: "liquidation",
          reason: "Liquidazione guidata 2026-01-01 / 2026-12-31",
        }),
      );
    });
  });

  test("does not load anything without a stored token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<PresenzeBankHoursPage />);

    expect(screen.getByText("Caricamento dashboard banca ore...")).toBeInTheDocument();
    expect(screen.getByText("0 in attesa · 0 negativi")).toBeInTheDocument();
    expect(screen.getAllByText("0h")).toHaveLength(4);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(mocks.getPresenzeBankHoursDashboard).not.toHaveBeenCalled();
    expect(mocks.getPresenzeBankHoursCollaboratorDetail).not.toHaveBeenCalled();
  });

  test("skips the detail request when the token expires after the dashboard load", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    render(<PresenzeBankHoursPage />);

    expect(await screen.findByText("AMADU SALVATORE")).toBeInTheDocument();
    expect(screen.getAllByRole("row")[1]).toHaveClass("bg-[#eef9f7]");
    expect(screen.getByText("Nessun collaboratore selezionato")).toBeInTheDocument();
    expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(2);
    expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(1);
    expect(mocks.getPresenzeBankHoursCollaboratorDetail).not.toHaveBeenCalled();
  });

  test("shows the empty dashboard and the placeholders without a selected collaborator", async () => {
    const pending = deferred<ReturnType<typeof buildDashboard>>();
    mocks.getPresenzeBankHoursDashboard.mockReturnValue(pending.promise);
    render(<PresenzeBankHoursPage />);

    expect(screen.getByText("Caricamento dashboard banca ore...")).toBeInTheDocument();
    await act(async () => {
      pending.resolve(buildDashboard([]));
    });

    expect(await screen.findByText("Nessun saldo banca ore")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un collaboratore")).toBeInTheDocument();
    expect(screen.getByText("Apri una riga per vedere snapshot giornaliere, saldo disponibile e workflow manuale.")).toBeInTheDocument();
    expect(screen.getByText("Nessun collaboratore selezionato")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un collaboratore per vedere il riepilogo CCNL del periodo.")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un collaboratore per vedere snapshot e rettifiche.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea movimento" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Proponi liquidazione" })).not.toBeInTheDocument();
    expect(screen.queryByText("Apri scheda")).not.toBeInTheDocument();
    expect(mocks.getPresenzeBankHoursCollaboratorDetail).not.toHaveBeenCalled();
  });

  test("debounces the dashboard reload and forwards the filters", async () => {
    render(<PresenzeBankHoursPage />);
    await screen.findByText("Saldo importato giornaliere");
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenLastCalledWith(
      "token",
      expect.objectContaining({ q: undefined, negativeOnly: false, pendingAdjustmentsOnly: false, manualAdjustmentsOnly: false }),
    );

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "   " } });
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(3));
    expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenLastCalledWith("token", expect.objectContaining({ q: undefined }));
    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "  amadu " } });
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenLastCalledWith("token", expect.objectContaining({ q: "amadu" })));
    fireEvent.change(screen.getByLabelText("Dal"), { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByLabelText("Al"), { target: { value: "2026-03-31" } });
    await waitFor(() =>
      expect(mocks.getPresenzeBankHoursCollaboratorDetail).toHaveBeenLastCalledWith("token", "collab-1", { dateFrom: "2026-02-01", dateTo: "2026-03-31" }),
    );

    const negative = screen.getByRole("button", { name: "Solo saldi negativi" });
    const pendingOnly = screen.getByRole("button", { name: "Solo rettifiche in attesa" });
    const manual = screen.getByRole("button", { name: "Solo con rettifiche manuali" });
    expect(negative).toHaveClass("bg-rose-50");
    expect(pendingOnly).toHaveClass("bg-amber-50");
    expect(manual).toHaveClass("bg-sky-50");
    fireEvent.click(negative);
    fireEvent.click(pendingOnly);
    fireEvent.click(manual);
    expect(negative).toHaveClass("bg-rose-600");
    expect(pendingOnly).toHaveClass("bg-amber-600");
    expect(manual).toHaveClass("bg-sky-700");
    await waitFor(() =>
      expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenLastCalledWith("token", {
        dateFrom: "2026-02-01",
        dateTo: "2026-03-31",
        q: "amadu",
        negativeOnly: true,
        pendingAdjustmentsOnly: true,
        manualAdjustmentsOnly: true,
      }),
    );
  });

  test("renders the alternative row, detail and timeline branches", async () => {
    mocks.getPresenzeBankHoursDashboard.mockResolvedValue(
      buildDashboard([
        buildItem({
          contract_kind: null,
          standard_daily_minutes: null,
          contract_profile_source: "missing",
          effective_balance_minutes: -90,
          pending_adjustment_count: 0,
          last_adjustment_status: "approved",
        }),
        buildItem({
          collaborator_id: "collab-2",
          collaborator_name: "ROSSI MARIA",
          employee_code: "2001",
          contract_kind: "dirigente",
          contract_profile_source: "derived",
          pending_adjustment_count: 0,
          last_adjustment_status: null,
        }),
        buildItem({
          collaborator_id: "collab-3",
          collaborator_name: "BIANCHI LUCA",
          employee_code: "3001",
          contract_kind: "impiegato",
          pending_adjustment_count: 0,
          last_adjustment_status: "rejected",
        }),
      ]),
    );
    mocks.getPresenzeBankHoursCollaboratorDetail.mockImplementation(async (_token: string, collaboratorId: string) => {
      if (collaboratorId === "collab-2") {
        return buildDetail({
          collaborator: { ...buildDetail().collaborator, id: "collab-2", name: "ROSSI MARIA", contract_kind: "quadro" },
          contract_profile_source: "derived",
          snapshots: [],
          adjustments: [],
        });
      }
      return buildDetail({
        collaborator: { ...buildDetail().collaborator, contract_kind: null, standard_daily_minutes: null },
        contract_profile_source: "missing",
        date_from: null,
        effective_balance_minutes: -90,
        available_debit_days: null,
        compensation_summary: {
          ...buildDetail().compensation_summary,
          ordinary_night_bonus_threshold_met: true,
          ordinary_night_bonus_rate: null,
        },
        liquidation_guidance: buildGuidance({ requires_profile_review: true, included_overtime_buckets: [], allow_derived_profile: true }),
        snapshots: [{ ...buildDetail().snapshots[0], period_start: null }],
        adjustments: [
          buildAdjustment({ id: "adj-p", kind: "credit", delta_minutes: 75, reason: "Carico pending", note: "Nota HR", created_by_label: null, created_at: null }),
          buildAdjustment({ id: "adj-a", kind: "debit", approval_status: "approved", reason: "Scarico approvato" }),
          buildAdjustment({ id: "adj-r", kind: "correction", approval_status: "rejected", delta_minutes: 0, reason: "Correzione respinta" }),
        ],
      });
    });

    render(<PresenzeBankHoursPage />);
    expect(await screen.findByText("Carico pending")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(2), { timeout: 1500 });

    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveClass("bg-[#eef9f7]");
    expect(rows[2]).toHaveClass("hover:bg-gray-50");
    expect(within(rows[1]).getByText("Profilo non definito")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Std —")).toBeInTheDocument();
    expect(within(rows[1]).getByText("profilo mancante")).toHaveClass("bg-rose-50");
    expect(within(rows[1]).getByText("-1h 30m")).toHaveClass("text-rose-700");
    expect(within(rows[1]).getByText("Approvata")).toHaveClass("bg-emerald-100");
    expect(within(rows[2]).getByText("dirigente")).toBeInTheDocument();
    expect(within(rows[2]).getByText("profilo derivato")).toHaveClass("bg-emerald-50");
    expect(within(rows[2]).getByText("Nessuna rettifica")).toBeInTheDocument();
    expect(within(rows[3]).getByText("Impiegato")).toBeInTheDocument();
    expect(within(rows[3]).getByText("Respinta")).toHaveClass("bg-rose-100");

    expect(screen.getByText("Equivalente standard: —")).toBeInTheDocument();
    expect(screen.getByText("Giorni equivalenti:")).toBeInTheDocument();
    expect(screen.getByText("non applicabile")).toHaveClass("text-emerald-700");
    expect(screen.getByText("nessuno")).toBeInTheDocument();
    expect(screen.getByText("si")).toBeInTheDocument();
    expect(screen.getByText("Liquidazione guidata").parentElement).toHaveClass("border-amber-200");
    expect(screen.getByText("Qualita profilo").nextElementSibling).toHaveClass("text-rose-700");
    expect(screen.getByText("— → 31 mag 2026")).toBeInTheDocument();

    const pendingCard = adjustmentCard("Carico pending");
    expect(within(pendingCard).getByText("2026-05-20 · Carico")).toBeInTheDocument();
    expect(within(pendingCard).getByText("1h 15m")).toHaveClass("text-emerald-700");
    expect(within(pendingCard).getByText("Nota HR")).toBeInTheDocument();
    expect(within(pendingCard).getByText("Creata da sistema · —")).toBeInTheDocument();
    expect(within(pendingCard).getByText("In attesa")).toHaveClass("bg-amber-100");
    expect(within(pendingCard).getByRole("button", { name: "Approva" })).toBeInTheDocument();
    const approvedCard = adjustmentCard("Scarico approvato");
    expect(within(approvedCard).getByText("2026-05-20 · Scarico")).toBeInTheDocument();
    expect(within(approvedCard).getByText("-2h")).toHaveClass("text-rose-700");
    expect(within(approvedCard).queryByRole("button", { name: "Approva" })).not.toBeInTheDocument();
    const rejectedCard = adjustmentCard("Correzione respinta");
    expect(within(rejectedCard).getByText("2026-05-20 · Correzione")).toBeInTheDocument();

    fireEvent.click(within(pendingCard).getByRole("button", { name: "Modifica" }));
    expect(screen.getByRole("button", { name: "Aggiorna movimento" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ore")).toHaveValue("1.25");
    expect(screen.getByLabelText("Nota")).toHaveValue("Nota HR");
    fireEvent.click(within(approvedCard).getByRole("button", { name: "Modifica" }));
    expect(screen.getByLabelText("Nota")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Annulla modifica" }));
    expect(screen.getByRole("button", { name: "Crea movimento" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Annulla modifica" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Proponi liquidazione/ }));
    expect(screen.getByLabelText("Motivo")).toHaveValue("Liquidazione guidata banca ore");
    expect(screen.getByText("Liquidazione guidata caricata nel form.")).toBeInTheDocument();

    fireEvent.click(screen.getByText("ROSSI MARIA"));
    expect(await screen.findByText("Nessuno snapshot banca ore nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna rettifica o liquidazione nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Quadro")).toBeInTheDocument();
    expect(screen.getByText("Qualita profilo").nextElementSibling).toHaveTextContent("profilo derivato");
    expect(screen.getByText("Liquidazione guidata").parentElement).toHaveClass("border-sky-100");
    expect(screen.getByText("Apri scheda")).toHaveAttribute("href", "/presenze/collaboratori/collab-2");
  });

  test("shows the detail loading state while the collaborator detail is pending", async () => {
    const pending = deferred<ReturnType<typeof buildDetail>>();
    mocks.getPresenzeBankHoursCollaboratorDetail.mockReturnValue(pending.promise);
    render(<PresenzeBankHoursPage />);

    expect(await screen.findByText("Caricamento dettaglio banca ore...")).toBeInTheDocument();
    expect(screen.getByText("Caricamento timeline...")).toBeInTheDocument();
    await act(async () => {
      pending.resolve(buildDetail());
    });
    expect(await screen.findByText("Saldo importato giornaliere")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento timeline...")).not.toBeInTheDocument();
  });

  test("keeps the selection on reload and falls back to the first row when it disappears", async () => {
    const twoItems = buildDashboard([buildItem(), buildItem({ collaborator_id: "collab-2", collaborator_name: "ROSSI MARIA" })]);
    mocks.getPresenzeBankHoursDashboard.mockResolvedValue(twoItems);
    render(<PresenzeBankHoursPage />);
    await screen.findByText("ROSSI MARIA");
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(2), { timeout: 1500 });

    fireEvent.click(screen.getByText("ROSSI MARIA"));
    await waitFor(() => expect(mocks.getPresenzeBankHoursCollaboratorDetail).toHaveBeenLastCalledWith("token", "collab-2", expect.anything()));

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-05-02" } });
    fireEvent.change(screen.getByLabelText("Ore"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Carico" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));
    expect(await screen.findByText("Rettifica banca ore creata.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(3));
    expect(screen.getAllByRole("row")[2]).toHaveClass("bg-[#eef9f7]");

    mocks.getPresenzeBankHoursDashboard.mockResolvedValue(buildDashboard([buildItem()]));
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-05-03" } });
    fireEvent.change(screen.getByLabelText("Ore"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Carico bis" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));
    await waitFor(() => expect(screen.queryByText("ROSSI MARIA")).not.toBeInTheDocument());
    expect(screen.getAllByRole("row")[1]).toHaveClass("bg-[#eef9f7]");
    await waitFor(() => expect(mocks.getPresenzeBankHoursCollaboratorDetail).toHaveBeenLastCalledWith("token", "collab-1", expect.anything()));
  });

  test("validates the form and maps every kind to signed minutes", async () => {
    await renderLoaded();
    const submit = () => fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));

    submit();
    expect(screen.getByText("Compila data, tipo, delta ore e motivo.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-05-02" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "   " } });
    fireEvent.change(screen.getByLabelText("Ore"), { target: { value: "1" } });
    submit();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Motivo" } });
    for (const invalid of ["   ", "abc", "0"]) {
      fireEvent.change(screen.getByLabelText("Ore"), { target: { value: invalid } });
      submit();
    }
    expect(mocks.createPresenzeBankHoursAdjustment).not.toHaveBeenCalled();
    expect(screen.getByText("Tipo attivo:").textContent).toContain("Correzione");

    const cases: Array<[string, string, string, number]> = [
      ["credit", "-1,5", "Carico", 90],
      ["debit", "2", "Scarico", -120],
      ["liquidation", "-0.5", "Liquidazione", -30],
      ["correction", "-1.25", "Correzione", -75],
    ];
    for (const [kind, hours, label, expected] of cases) {
      fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-05-02" } });
      fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: kind } });
      expect(screen.getByText("Tipo attivo:").textContent).toContain(label);
      fireEvent.change(screen.getByLabelText("Ore"), { target: { value: hours } });
      fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: `  Motivo ${kind} ` } });
      fireEvent.change(screen.getByLabelText("Nota"), { target: { value: kind === "credit" ? "  nota " : "   " } });
      submit();
      await waitFor(() =>
        expect(mocks.createPresenzeBankHoursAdjustment).toHaveBeenLastCalledWith("token", {
          collaborator_id: "collab-1",
          adjustment_date: "2026-05-02",
          delta_minutes: expected,
          kind,
          reason: `Motivo ${kind}`,
          note: kind === "credit" ? "nota" : null,
        }),
      );
      await waitFor(() => expect(screen.getByLabelText("Data")).toHaveValue(""));
    }
    expect(screen.queryByText("Compila data, tipo, delta ore e motivo.")).not.toBeInTheDocument();
  });

  test("updates an existing adjustment and reports save errors", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(
      buildDetail({ adjustments: [buildAdjustment({ id: "adj-9", kind: "debit", delta_minutes: -90, reason: "Scarico", note: "n" })] }),
    );
    await renderLoaded();
    await screen.findByText("Scarico", { selector: "p.text-sm" });

    fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
    expect(screen.getByLabelText("Data")).toHaveValue("2026-05-20");
    expect(screen.getByLabelText("Tipo")).toHaveValue("debit");
    expect(screen.getByLabelText("Ore")).toHaveValue("-1.5");
    const update = deferred<unknown>();
    mocks.updatePresenzeBankHoursAdjustment.mockReturnValueOnce(update.promise);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna movimento" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    await act(async () => {
      update.resolve(buildAdjustment());
    });
    expect(await screen.findByText("Rettifica banca ore aggiornata.")).toBeInTheDocument();
    expect(mocks.updatePresenzeBankHoursAdjustment).toHaveBeenCalledWith("token", "adj-9", {
      adjustment_date: "2026-05-20",
      delta_minutes: -90,
      kind: "debit",
      reason: "Scarico",
      note: "n",
    });
    expect(screen.getByRole("button", { name: "Crea movimento" })).toBeInTheDocument();

    mocks.createPresenzeBankHoursAdjustment.mockRejectedValueOnce(new Error("Saldo insufficiente"));
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-05-02" } });
    fireEvent.change(screen.getByLabelText("Ore"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Motivo" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));
    expect(await screen.findByText("Saldo insufficiente")).toBeInTheDocument();
    expect(screen.queryByText("Rettifica banca ore aggiornata.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Motivo")).toHaveValue("Motivo");

    mocks.createPresenzeBankHoursAdjustment.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));
    expect(await screen.findByText("Errore salvataggio rettifica banca ore")).toBeInTheDocument();
  });

  test("approves, rejects and reports review errors", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(buildDetail({ adjustments: [buildAdjustment()] }));
    await renderLoaded();
    await screen.findByRole("button", { name: "Approva" });

    const review = deferred<unknown>();
    mocks.reviewPresenzeBankHoursAdjustment.mockReturnValueOnce(review.promise);
    fireEvent.click(screen.getByRole("button", { name: "Approva" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Respinge" })).toBeDisabled());
    await act(async () => {
      review.resolve(buildAdjustment());
    });
    expect(await screen.findByText("Rettifica approvata.")).toBeInTheDocument();
    expect(mocks.reviewPresenzeBankHoursAdjustment).toHaveBeenLastCalledWith("token", "adj-1", {
      approval_status: "approved",
      approval_note: "Verificata da HR.",
    });

    fireEvent.click(screen.getByRole("button", { name: "Respinge" }));
    expect(await screen.findByText("Rettifica respinta.")).toBeInTheDocument();
    expect(mocks.reviewPresenzeBankHoursAdjustment).toHaveBeenLastCalledWith("token", "adj-1", {
      approval_status: "rejected",
      approval_note: "Da rivedere da HR.",
    });

    mocks.reviewPresenzeBankHoursAdjustment.mockRejectedValueOnce(new Error("Non autorizzato"));
    fireEvent.click(screen.getByRole("button", { name: "Approva" }));
    expect(await screen.findByText("Non autorizzato")).toBeInTheDocument();
    expect(screen.queryByText("Rettifica respinta.")).not.toBeInTheDocument();

    mocks.reviewPresenzeBankHoursAdjustment.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByRole("button", { name: "Respinge" }));
    expect(await screen.findByText("Errore revisione rettifica banca ore")).toBeInTheDocument();
  });

  test("deletes adjustments, resetting the form only when it is being edited", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(
      buildDetail({
        adjustments: [
          buildAdjustment({ id: "adj-1", reason: "Primo movimento" }),
          buildAdjustment({ id: "adj-2", reason: "Secondo movimento", approval_status: "approved" }),
        ],
      }),
    );
    await renderLoaded();
    await screen.findByText("Primo movimento");

    fireEvent.click(within(adjustmentCard("Primo movimento")).getByRole("button", { name: "Modifica" }));
    const removal = deferred<unknown>();
    mocks.deletePresenzeBankHoursAdjustment.mockReturnValueOnce(removal.promise);
    fireEvent.click(within(adjustmentCard("Secondo movimento")).getByRole("button", { name: "Elimina" }));
    expect(await within(adjustmentCard("Secondo movimento")).findByRole("button", { name: "Eliminazione..." })).toBeDisabled();
    expect(within(adjustmentCard("Primo movimento")).getByRole("button", { name: "Elimina" })).toBeEnabled();
    await act(async () => {
      removal.resolve(undefined);
    });
    expect(await screen.findByText("Rettifica eliminata.")).toBeInTheDocument();
    expect(mocks.deletePresenzeBankHoursAdjustment).toHaveBeenLastCalledWith("token", "adj-2");
    expect(screen.getByRole("button", { name: "Aggiorna movimento" })).toBeInTheDocument();

    fireEvent.click(within(adjustmentCard("Primo movimento")).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.deletePresenzeBankHoursAdjustment).toHaveBeenLastCalledWith("token", "adj-1"));
    expect(await screen.findByRole("button", { name: "Crea movimento" })).toBeInTheDocument();

    mocks.deletePresenzeBankHoursAdjustment.mockRejectedValueOnce(new Error("Gia approvata"));
    fireEvent.click(within(adjustmentCard("Primo movimento")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Gia approvata")).toBeInTheDocument();
    expect(screen.queryByText("Rettifica eliminata.")).not.toBeInTheDocument();

    mocks.deletePresenzeBankHoursAdjustment.mockRejectedValueOnce(null);
    fireEvent.click(within(adjustmentCard("Primo movimento")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Errore eliminazione rettifica banca ore")).toBeInTheDocument();
    expect(within(adjustmentCard("Primo movimento")).getByRole("button", { name: "Elimina" })).toBeEnabled();
  });

  test("ignores submit, review and delete when the token has expired", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(buildDetail({ adjustments: [buildAdjustment()] }));
    await renderLoaded();
    await screen.findByRole("button", { name: "Approva" });

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));
    fireEvent.click(screen.getByRole("button", { name: "Approva" }));
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.queryByText("Compila data, tipo, delta ore e motivo.")).not.toBeInTheDocument();
    expect(mocks.createPresenzeBankHoursAdjustment).not.toHaveBeenCalled();
    expect(mocks.reviewPresenzeBankHoursAdjustment).not.toHaveBeenCalled();
    expect(mocks.deletePresenzeBankHoursAdjustment).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Elimina" })).toBeEnabled();
  });

  test("reports dashboard load errors with the message or the fallback", async () => {
    mocks.getPresenzeBankHoursDashboard.mockRejectedValue(new Error("Dashboard non disponibile"));
    const { unmount } = render(<PresenzeBankHoursPage />);
    expect(await screen.findByText("Dashboard non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun saldo banca ore")).toBeInTheDocument();
    unmount();

    mocks.getPresenzeBankHoursDashboard.mockRejectedValue({ status: 500 });
    render(<PresenzeBankHoursPage />);
    expect(await screen.findByText("Errore caricamento dashboard banca ore")).toBeInTheDocument();
  });

  test("reports detail load errors with the message or the fallback", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockRejectedValue(new Error("Dettaglio non disponibile"));
    const { unmount } = render(<PresenzeBankHoursPage />);
    expect(await screen.findByText("Dettaglio non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun collaboratore selezionato")).toBeInTheDocument();
    unmount();

    mocks.getPresenzeBankHoursCollaboratorDetail.mockRejectedValue("offline");
    render(<PresenzeBankHoursPage />);
    expect(await screen.findByText("Errore caricamento dettaglio banca ore")).toBeInTheDocument();
  });

  test("refuses to prefill a liquidation when nothing is liquidable", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(buildDetail({ liquidation_guidance: buildGuidance({ suggested_minutes: 0 }) }));
    await renderLoaded();

    const propose = screen.getByRole("button", { name: "Proponi liquidazione" });
    expect(propose).toBeDisabled();
    act(() => {
      invokeReactOnClick(propose);
    });
    expect(screen.getByText("Nel periodo selezionato non risultano minuti liquidabili da precompilare.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tipo")).toHaveValue("correction");
    expect(screen.getByLabelText("Motivo")).toHaveValue("");
  });

  test("reloads dashboard and detail only after a successful save or review and clears stale messages", async () => {
    mocks.getPresenzeBankHoursCollaboratorDetail.mockResolvedValue(buildDetail({ adjustments: [buildAdjustment()] }));
    await renderLoaded();
    await screen.findByRole("button", { name: "Approva" });
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(2));
    const dashboardCalls = mocks.getPresenzeBankHoursDashboard.mock.calls.length;
    const detailCalls = mocks.getPresenzeBankHoursCollaboratorDetail.mock.calls.length;

    mocks.reviewPresenzeBankHoursAdjustment.mockRejectedValueOnce(new Error("Non autorizzato"));
    fireEvent.click(screen.getByRole("button", { name: "Approva" }));
    expect(await screen.findByText("Non autorizzato")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approva" })).not.toBeDisabled();
    expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(dashboardCalls);
    expect(mocks.getPresenzeBankHoursCollaboratorDetail).toHaveBeenCalledTimes(detailCalls);

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-05-03" } });
    fireEvent.change(screen.getByLabelText("Ore"), { target: { value: "2,5" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: " Carico " } });
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "credit" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea movimento" }));
    expect(await screen.findByText("Rettifica banca ore creata.")).toBeInTheDocument();
    expect(screen.queryByText("Non autorizzato")).not.toBeInTheDocument();
    expect(mocks.createPresenzeBankHoursAdjustment).toHaveBeenCalledWith("token", {
      collaborator_id: "collab-1",
      adjustment_date: "2026-05-03",
      delta_minutes: 150,
      kind: "credit",
      reason: "Carico",
      note: null,
    });
    await waitFor(() => expect(mocks.getPresenzeBankHoursDashboard).toHaveBeenCalledTimes(dashboardCalls + 1));
    expect(mocks.getPresenzeBankHoursCollaboratorDetail).toHaveBeenCalledTimes(detailCalls + 1);
    expect(mocks.getPresenzeBankHoursCollaboratorDetail).toHaveBeenLastCalledWith("token", "collab-1", {
      dateFrom: expect.any(String),
      dateTo: expect.any(String),
    });

    expect(screen.getByText("Notturno totale").nextElementSibling).toHaveTextContent("4h");
    expect(screen.getByText("Straord. diurno").nextElementSibling).toHaveTextContent("2h");
    expect(screen.getByText("Straord. notturno").nextElementSibling).toHaveTextContent("0h");
    expect(screen.getByText("Straord. fest. nott.").nextElementSibling).toHaveTextContent("0h");
    expect(screen.getByText("Notti nel periodo").nextElementSibling).toHaveTextContent("1");
    expect(screen.getByText("Picco mensile notti").nextElementSibling).toHaveTextContent("1");
    expect(screen.getByText("10%")).toHaveClass("text-amber-700");
    expect(screen.getByText("Disponibile:").parentElement).toHaveTextContent("Tipo attivo: CorrezioneDisponibile: 10hGiorni equivalenti: 1.43 gg");
  });
});
