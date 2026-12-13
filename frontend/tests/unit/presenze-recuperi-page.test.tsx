import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeRecuperiPage from "@/app/presenze/recuperi/page";
import type {
  PresenzeDailyRecord,
  PresenzeRecoveryAdjustment,
  PresenzeRecoveryBalanceItem,
  PresenzeRecoveryDashboardResponse,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  createPresenzeRecoveryAdjustment: vi.fn(),
  deletePresenzeRecoveryAdjustment: vi.fn(),
  getPresenzeCollaboratorCalendar: vi.fn(),
  getPresenzeRecoveryDashboard: vi.fn(),
  listPresenzeRecoveryAdjustments: vi.fn(),
  reviewPresenzeRecoveryAdjustment: vi.fn(),
  updatePresenzeRecoveryAdjustment: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  createPresenzeRecoveryAdjustment: mocks.createPresenzeRecoveryAdjustment,
  deletePresenzeRecoveryAdjustment: mocks.deletePresenzeRecoveryAdjustment,
  getPresenzeCollaboratorCalendar: mocks.getPresenzeCollaboratorCalendar,
  getPresenzeRecoveryDashboard: mocks.getPresenzeRecoveryDashboard,
  listPresenzeRecoveryAdjustments: mocks.listPresenzeRecoveryAdjustments,
  reviewPresenzeRecoveryAdjustment: mocks.reviewPresenzeRecoveryAdjustment,
  updatePresenzeRecoveryAdjustment: mocks.updatePresenzeRecoveryAdjustment,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

const YEAR = new Date().getFullYear();
const YEAR_START = `${YEAR}-01-01`;
const YEAR_END = `${YEAR}-12-31`;

function balanceItem(overrides: Partial<PresenzeRecoveryBalanceItem>): PresenzeRecoveryBalanceItem {
  return {
    collaborator_id: "c1",
    employee_code: "E001",
    collaborator_name: "Mario Rossi",
    company_code: "53",
    application_user_id: null,
    matured_days: 2,
    used_days: 1,
    manual_delta_days: 1,
    balance_days: 2,
    pending_validation_count: 0,
    manual_adjustment_count: 0,
    pending_adjustment_count: 0,
    last_matured_date: null,
    last_used_date: null,
    last_adjustment_date: null,
    last_adjustment_status: null,
    ...overrides,
  };
}

const ITEMS: PresenzeRecoveryBalanceItem[] = [
  balanceItem({
    collaborator_id: "c1",
    pending_validation_count: 3,
    manual_adjustment_count: 2,
    pending_adjustment_count: 4,
    last_adjustment_status: "pending",
    last_matured_date: "2026-03-10",
  }),
  balanceItem({
    collaborator_id: "c2",
    employee_code: "E002",
    collaborator_name: "Anna Bianchi",
    company_code: null,
    balance_days: -1,
    last_adjustment_status: "approved",
    last_used_date: "2026-04-11",
  }),
  balanceItem({
    collaborator_id: "c3",
    employee_code: "E003",
    collaborator_name: "Luca Verdi",
    last_adjustment_status: "rejected",
  }),
  balanceItem({
    collaborator_id: "c4",
    employee_code: "E004",
    collaborator_name: "Sara Neri",
  }),
];

function dashboardFixture(items: PresenzeRecoveryBalanceItem[] = ITEMS): PresenzeRecoveryDashboardResponse {
  return {
    date_from: YEAR_START,
    date_to: YEAR_END,
    collaborators_total: items.length,
    matured_days_total: 11,
    used_days_total: 12,
    manual_delta_days_total: 13,
    balance_days_total: 14,
    pending_validation_total: 15,
    pending_adjustments_total: 16,
    negative_balance_total: 17,
    items,
  };
}

function dailyRecord(overrides: Partial<PresenzeDailyRecord>): PresenzeDailyRecord {
  return {
    id: "r1",
    work_date: "2026-05-01",
    grants_recovery_day: false,
    recovery_day_credit: 0,
    uses_recovery_day: false,
    recovery_day_debit: 0,
    request_description: null,
    detail_status: null,
    stato: null,
    validation_status: "pending",
    ...overrides,
  } as PresenzeDailyRecord;
}

const RECORDS: PresenzeDailyRecord[] = [
  dailyRecord({ id: "r1", work_date: "2026-05-01", grants_recovery_day: true, recovery_day_credit: 1, request_description: "Festivita soppressa", validation_status: "validated" }),
  dailyRecord({ id: "r2", work_date: "2026-05-02", uses_recovery_day: true, recovery_day_debit: 1, detail_status: "Riposo compensativo" }),
  dailyRecord({ id: "r3", work_date: "2026-05-03", uses_recovery_day: true, recovery_day_debit: 2, stato: "Stato OK" }),
  dailyRecord({ id: "r4", work_date: "2026-05-04", grants_recovery_day: true, recovery_day_credit: 3 }),
  dailyRecord({ id: "r5", work_date: "2026-05-05" }),
];

function adjustment(overrides: Partial<PresenzeRecoveryAdjustment>): PresenzeRecoveryAdjustment {
  return {
    id: "a1",
    collaborator_id: "c1",
    adjustment_date: "2026-06-01",
    delta_days: 2,
    kind: "credit",
    approval_status: "pending",
    reason: "Motivo pendente",
    note: "Nota pendente",
    approval_note: null,
    created_by_user_id: null,
    updated_by_user_id: null,
    reviewed_by_user_id: null,
    created_by_label: "HR Uno",
    updated_by_label: null,
    reviewed_by_label: null,
    created_at: "2026-06-01T10:00:00Z",
    updated_at: "2026-06-01T10:00:00Z",
    reviewed_at: null,
    ...overrides,
  };
}

const ADJUSTMENTS: PresenzeRecoveryAdjustment[] = [
  adjustment({}),
  adjustment({
    id: "a2",
    adjustment_date: "2026-06-02",
    delta_days: -1,
    kind: "debit",
    approval_status: "approved",
    reason: "Motivo approvato",
    note: null,
    approval_note: "ok HR",
    created_by_label: null,
    updated_at: "2026-06-03T10:00:00Z",
    reviewed_at: "2026-06-04T10:00:00Z",
  }),
  adjustment({
    id: "a3",
    adjustment_date: "2026-06-05",
    delta_days: 1,
    kind: "correction",
    approval_status: "rejected",
    reason: "Motivo respinto",
    note: null,
    created_by_label: "HR Tre",
    updated_by_label: "Editor",
    reviewed_by_label: "Revisore",
    created_at: "",
    updated_at: "2026-06-06T10:00:00Z",
    reviewed_at: "2026-06-07T10:00:00Z",
  }),
];

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function renderPage() {
  render(<PresenzeRecuperiPage />);
  await waitFor(() => expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenCalledTimes(2));
  await screen.findByText("Festivita soppressa");
}

function adjustmentCard(title: string): HTMLElement {
  const card = screen.getByText(title).closest("div.rounded-2xl");
  if (!(card instanceof HTMLElement)) throw new Error(`card not found: ${title}`);
  return card;
}

function kpiValue(label: string): string | null | undefined {
  const node = screen.getAllByText(label).find((element) => element.className.includes("tracking-[0.16em]"));
  return node?.nextElementSibling?.textContent;
}

describe("Presenze recuperi page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getPresenzeRecoveryDashboard.mockResolvedValue(dashboardFixture());
    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({ items: RECORDS });
    mocks.listPresenzeRecoveryAdjustments.mockResolvedValue(ADJUSTMENTS);
    mocks.createPresenzeRecoveryAdjustment.mockResolvedValue(ADJUSTMENTS[0]);
    mocks.updatePresenzeRecoveryAdjustment.mockResolvedValue(ADJUSTMENTS[0]);
    mocks.reviewPresenzeRecoveryAdjustment.mockResolvedValue(ADJUSTMENTS[0]);
    mocks.deletePresenzeRecoveryAdjustment.mockResolvedValue(undefined);
  });

  test("renders totals, monitored collaborators, selected detail and chronology", async () => {
    await renderPage();

    expect(screen.getByRole("heading", { name: "Recuperi giornaliere" })).toBeInTheDocument();
    expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenNthCalledWith(1, "token", {
      dateFrom: YEAR_START,
      dateTo: YEAR_END,
      q: undefined,
      negativeOnly: false,
      pendingValidationOnly: false,
      pendingAdjustmentsOnly: false,
      manualAdjustmentsOnly: false,
    });
    expect(mocks.getPresenzeCollaboratorCalendar).toHaveBeenCalledWith("token", "c1", YEAR_START, YEAR_END);
    expect(mocks.listPresenzeRecoveryAdjustments).toHaveBeenCalledWith("token", "c1");

    expect(kpiValue("Maturati")).toBe("11");
    expect(kpiValue("Fruiti")).toBe("12");
    expect(kpiValue("Rettifiche")).toBe("13");
    expect(kpiValue("Saldo")).toBe("14");
    expect(kpiValue("Da validare")).toBe("15");
    expect(kpiValue("Rettifiche in attesa")).toBe("16");
    expect(kpiValue("Saldi negativi")).toBe("17");
    const maturedCard = screen.getAllByText("Maturati").find((element) => element.tagName === "P")?.parentElement;
    expect(maturedCard).toHaveClass("rounded-2xl", "border", "border-violet-100", "bg-violet-50", "p-4");
    expect(maturedCard?.firstElementChild).toHaveClass("text-xs", "uppercase", "tracking-[0.16em]", "text-violet-600");
    expect(maturedCard?.lastElementChild).toHaveClass("mt-2", "text-2xl", "font-semibold", "text-violet-950");

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(5);
    expect(rows[1]).toHaveClass("bg-[#eef7f0]");
    expect(rows[2]).toHaveClass("hover:bg-gray-50");
    expect(within(rows[1]).getByText("(2)")).toBeInTheDocument();
    expect(within(rows[1]).getByText("3 da validare")).toBeInTheDocument();
    expect(within(rows[1]).getByText("4 in attesa")).toBeInTheDocument();
    expect(within(rows[1]).getByText("E001 · Globale")).toBeInTheDocument();
    expect(within(rows[2]).getByText("-1")).toHaveClass("text-red-700");
    expect(within(rows[2]).getByText("Allineato")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Approvata")).toHaveClass("bg-emerald-100");
    expect(within(rows[3]).getByText("Respinta")).toHaveClass("bg-red-100");
    expect(within(rows[4]).getByText("Nessuna rettifica")).toBeInTheDocument();

    expect(screen.getByText("E001 · azienda 53")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri scheda" })).toHaveAttribute("href", "/presenze/collaboratori/c1");
    expect(screen.getByText("Ultimo workflow HR").nextElementSibling).toHaveTextContent("In attesa");
    expect(screen.getByText(formatDate("2026-03-10"))).toBeInTheDocument();
    expect(screen.getByText("Validazioni pendenti").nextElementSibling).toHaveTextContent("3");

    expect(screen.getByText("2026-05-01 · Maturato +1")).toBeInTheDocument();
    expect(screen.getByText("2026-05-01 · Maturato +1").closest("div.rounded-2xl")).toHaveClass("border-violet-200");
    expect(screen.getByText("2026-05-02 · Fruito -1")).toBeInTheDocument();
    expect(screen.getByText("2026-05-02 · Fruito -1").closest("div.rounded-2xl")).toHaveClass("border-fuchsia-200");
    expect(screen.getByText("Riposo compensativo")).toBeInTheDocument();
    expect(screen.getByText("Stato OK")).toBeInTheDocument();
    expect(screen.getByText("Movimento da cartellino giornaliero")).toBeInTheDocument();
    expect(screen.getByText("credito 1")).toBeInTheDocument();
    expect(screen.getByText("debito 2")).toBeInTheDocument();
    expect(screen.getByText("validata")).toBeInTheDocument();
    expect(screen.getAllByText("da validare")).toHaveLength(3);
    expect(screen.queryByText(/2026-05-05/)).not.toBeInTheDocument();

    const pending = adjustmentCard("2026-06-01 · rettifica HR +2");
    expect(within(pending).getByText("Motivo pendente · Nota pendente")).toBeInTheDocument();
    expect(within(pending).getByText(`creata da HR Uno il ${formatDateTime("2026-06-01T10:00:00Z")}`)).toBeInTheDocument();
    expect(within(pending).getByText("In attesa")).toHaveClass("bg-amber-100");
    expect(within(pending).getByRole("button", { name: "Approva" })).toBeInTheDocument();
    expect(within(pending).getByRole("button", { name: "Respingi" })).toBeInTheDocument();

    const approved = adjustmentCard("2026-06-02 · rettifica HR -1");
    expect(within(approved).getByText("Motivo approvato · revisione: ok HR")).toBeInTheDocument();
    expect(
      within(approved).getByText(
        `creata da n/d il ${formatDateTime("2026-06-01T10:00:00Z")} · aggiornata da n/d il ${formatDateTime("2026-06-03T10:00:00Z")} · revisionata da n/d il ${formatDateTime("2026-06-04T10:00:00Z")}`,
      ),
    ).toBeInTheDocument();
    expect(within(approved).queryByRole("button", { name: "Approva" })).not.toBeInTheDocument();
    expect(within(approved).getByRole("button", { name: "Respingi" })).toBeInTheDocument();

    const rejected = adjustmentCard("2026-06-05 · rettifica HR +1");
    expect(within(rejected).getByText("Motivo respinto")).toBeInTheDocument();
    expect(
      within(rejected).getByText(
        `creata da HR Tre il — · aggiornata da Editor il ${formatDateTime("2026-06-06T10:00:00Z")} · revisionata da Revisore il ${formatDateTime("2026-06-07T10:00:00Z")}`,
      ),
    ).toBeInTheDocument();
    expect(within(rejected).getByRole("button", { name: "Approva" })).toBeInTheDocument();
    expect(within(rejected).queryByRole("button", { name: "Respingi" })).not.toBeInTheDocument();
    expect(screen.queryByText("Nessun movimento o rettifica nel periodo selezionato.")).not.toBeInTheDocument();
  });

  test("selects other collaborators and shows their fallback details", async () => {
    await renderPage();

    fireEvent.click(screen.getByText("Anna Bianchi"));
    expect(await screen.findByText("E002 · azienda n/d")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getPresenzeCollaboratorCalendar).toHaveBeenLastCalledWith("token", "c2", YEAR_START, YEAR_END));
    expect(screen.getByText("Ultimo workflow HR").nextElementSibling).toHaveTextContent("Approvata");
    expect(screen.getByText("Ultimo maturato").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Ultimo fruito").nextElementSibling).toHaveTextContent(formatDate("2026-04-11"));
    expect(screen.getByText("Saldo", { selector: ".text-gray-400" }).nextElementSibling).toHaveClass("text-red-700");

    mocks.getPresenzeCollaboratorCalendar.mockResolvedValue({ items: [] });
    mocks.listPresenzeRecoveryAdjustments.mockResolvedValue([]);
    fireEvent.click(screen.getByText("Sara Neri"));
    expect(await screen.findByText("Nessun movimento o rettifica nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Ultimo workflow HR").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Saldo", { selector: ".text-gray-400" }).nextElementSibling).toHaveClass("text-emerald-700");
  });

  test("debounces the dashboard reload and forwards filters, search and dates", async () => {
    await renderPage();

    const toggles = [
      ["Solo saldi negativi", "negativeOnly", "bg-red-600", "bg-red-50"],
      ["Solo da validare", "pendingValidationOnly", "bg-amber-600", "bg-amber-50"],
      ["Solo rettifiche in attesa", "pendingAdjustmentsOnly", "bg-orange-600", "bg-orange-50"],
      ["Solo con rettifiche manuali", "manualAdjustmentsOnly", "bg-sky-700", "bg-sky-50"],
    ] as const;
    for (const [label, flag, activeClass, idleClass] of toggles) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveClass(idleClass);
      fireEvent.click(button);
      expect(button).toHaveClass(activeClass);
      await waitFor(() =>
        expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenLastCalledWith("token", expect.objectContaining({ [flag]: true })),
      );
      fireEvent.click(button);
      expect(button).toHaveClass(idleClass);
    }

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "  Rossi  " } });
    await waitFor(() => expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenLastCalledWith("token", expect.objectContaining({ q: "Rossi" })));
    fireEvent.change(screen.getByLabelText("Dal"), { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByLabelText("Al"), { target: { value: "2026-02-28" } });
    await waitFor(() =>
      expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenLastCalledWith(
        "token",
        expect.objectContaining({ dateFrom: "2026-02-01", dateTo: "2026-02-28" }),
      ),
    );
    await waitFor(() => expect(mocks.getPresenzeCollaboratorCalendar).toHaveBeenLastCalledWith("token", "c1", "2026-02-01", "2026-02-28"));
  });

  test("renders the filter toggles in order with exact classes and type", async () => {
    await renderPage();

    const base = "rounded-full px-3 py-1.5 text-sm font-medium transition";
    const expected = [
      ["Solo saldi negativi", "bg-red-600 text-white", "bg-red-50 text-red-700"],
      ["Solo da validare", "bg-amber-600 text-white", "bg-amber-50 text-amber-700"],
      ["Solo rettifiche in attesa", "bg-orange-600 text-white", "bg-orange-50 text-orange-700"],
      ["Solo con rettifiche manuali", "bg-sky-700 text-white", "bg-sky-50 text-sky-700"],
    ] as const;
    const group = screen.getByRole("button", { name: expected[0][0] }).parentElement as HTMLElement;
    expect(Array.from(group.children).map((child) => child.textContent)).toEqual(expected.map(([label]) => label));
    for (const [label, activeClass, idleClass] of expected) {
      const button = screen.getByRole("button", { name: label });
      expect(button.parentElement).toBe(group);
      expect(button).toHaveAttribute("type", "button");
      expect(button.className).toBe(`${base} ${idleClass}`);
      fireEvent.click(button);
      expect(button.className).toBe(`${base} ${activeClass}`);
      fireEvent.click(button);
      expect(button.className).toBe(`${base} ${idleClass}`);
    }
  });

  test("validates and creates a manual adjustment", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Crea rettifica" }));
    expect(screen.getByText("Compila data, motivo e delta giorni intero diverso da zero.")).toBeInTheDocument();
    expect(mocks.createPresenzeRecoveryAdjustment).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-07-01" } });
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "credit" } });
    fireEvent.change(screen.getByLabelText("Delta giorni"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "  Verbale HR  " } });
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "   " } });

    const pending = deferred<PresenzeRecoveryAdjustment>();
    mocks.createPresenzeRecoveryAdjustment.mockReturnValueOnce(pending.promise);
    const dashboardCalls = mocks.getPresenzeRecoveryDashboard.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Crea rettifica" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(screen.queryByText("Compila data, motivo e delta giorni intero diverso da zero.")).not.toBeInTheDocument();
    pending.resolve(ADJUSTMENTS[0]);

    expect(await screen.findByText("Rettifica recupero creata.")).toBeInTheDocument();
    expect(mocks.createPresenzeRecoveryAdjustment).toHaveBeenCalledWith("token", {
      collaborator_id: "c1",
      adjustment_date: "2026-07-01",
      delta_days: 1,
      kind: "credit",
      reason: "Verbale HR",
      note: null,
    });
    await waitFor(() => expect(mocks.getPresenzeRecoveryDashboard.mock.calls.length).toBeGreaterThan(dashboardCalls));
    expect(screen.getByLabelText("Motivo")).toHaveValue("");
    expect(screen.getByText("E001 · azienda 53")).toBeInTheDocument();
  });

  test("edits, cancels and updates an existing adjustment", async () => {
    await renderPage();

    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Modifica" }));
    expect(screen.getByLabelText("Nota")).toHaveValue("Nota pendente");
    expect(screen.getByRole("button", { name: "Aggiorna rettifica" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annulla modifica" }));
    expect(screen.getByRole("button", { name: "Crea rettifica" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Annulla modifica" })).not.toBeInTheDocument();

    fireEvent.click(within(adjustmentCard("2026-06-02 · rettifica HR -1")).getByRole("button", { name: "Modifica" }));
    expect(screen.getByLabelText("Data")).toHaveValue("2026-06-02");
    expect(screen.getByLabelText("Delta giorni")).toHaveValue("-1");
    expect(screen.getByLabelText("Tipo")).toHaveValue("debit");
    expect(screen.getByLabelText("Motivo")).toHaveValue("Motivo approvato");
    expect(screen.getByLabelText("Nota")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: " Nota nuova " } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna rettifica" }));

    expect(await screen.findByText("Rettifica recupero aggiornata.")).toBeInTheDocument();
    expect(mocks.updatePresenzeRecoveryAdjustment).toHaveBeenCalledWith("token", "a2", {
      adjustment_date: "2026-06-02",
      delta_days: -1,
      kind: "debit",
      reason: "Motivo approvato",
      note: "Nota nuova",
    });
    expect(screen.getByRole("button", { name: "Crea rettifica" })).toBeInTheDocument();

    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Modifica" }));
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna rettifica" }));
    await waitFor(() =>
      expect(mocks.updatePresenzeRecoveryAdjustment).toHaveBeenLastCalledWith("token", "a1", {
        adjustment_date: "2026-06-01",
        delta_days: 2,
        kind: "credit",
        reason: "Motivo pendente",
        note: null,
      }),
    );
  });

  test("approves and rejects adjustments", async () => {
    await renderPage();

    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Approva" }));
    expect(await screen.findByText("Rettifica approvata.")).toBeInTheDocument();
    expect(mocks.reviewPresenzeRecoveryAdjustment).toHaveBeenCalledWith("token", "a1", {
      approval_status: "approved",
      approval_note: "Verificata da HR.",
    });

    fireEvent.click(within(adjustmentCard("2026-06-02 · rettifica HR -1")).getByRole("button", { name: "Respingi" }));
    expect(await screen.findByText("Rettifica respinta.")).toBeInTheDocument();
    expect(mocks.reviewPresenzeRecoveryAdjustment).toHaveBeenLastCalledWith("token", "a2", {
      approval_status: "rejected",
      approval_note: "Da rivedere da HR.",
    });
  });

  test("disables review actions while saving and reloads dashboard and detail only after success", async () => {
    await renderPage();
    const dashboardCalls = mocks.getPresenzeRecoveryDashboard.mock.calls.length;
    const detailCalls = mocks.listPresenzeRecoveryAdjustments.mock.calls.length;
    mocks.reviewPresenzeRecoveryAdjustment.mockRejectedValueOnce(new Error("review ko"));
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Approva" }));
    expect(await screen.findByText("review ko")).toBeInTheDocument();
    expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenCalledTimes(dashboardCalls);
    expect(mocks.listPresenzeRecoveryAdjustments).toHaveBeenCalledTimes(detailCalls);

    const pending = deferred<PresenzeRecoveryAdjustment>();
    mocks.reviewPresenzeRecoveryAdjustment.mockReturnValueOnce(pending.promise);
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Respingi" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Approva" })).toBeDisabled();
    expect(screen.queryByText("review ko")).not.toBeInTheDocument();
    expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenCalledTimes(dashboardCalls);
    pending.resolve(ADJUSTMENTS[0]);
    expect(await screen.findByText("Rettifica respinta.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.listPresenzeRecoveryAdjustments).toHaveBeenCalledTimes(detailCalls + 1));
    expect(mocks.getPresenzeRecoveryDashboard).toHaveBeenCalledTimes(dashboardCalls + 1);
    expect(mocks.listPresenzeRecoveryAdjustments).toHaveBeenLastCalledWith("token", "c1");
    expect(screen.getByRole("button", { name: "Crea rettifica" })).toBeEnabled();
  });

  test("deletes adjustments and resets the form when deleting the edited one", async () => {
    await renderPage();

    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Modifica" }));
    const pending = deferred<undefined>();
    mocks.deletePresenzeRecoveryAdjustment.mockReturnValueOnce(pending.promise);
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByRole("button", { name: "Eliminazione..." })).toBeDisabled();
    pending.resolve(undefined);
    expect(await screen.findByText("Rettifica eliminata.")).toBeInTheDocument();
    expect(mocks.deletePresenzeRecoveryAdjustment).toHaveBeenCalledWith("token", "a1");
    expect(screen.getByRole("button", { name: "Crea rettifica" })).toBeInTheDocument();

    fireEvent.click(within(adjustmentCard("2026-06-02 · rettifica HR -1")).getByRole("button", { name: "Modifica" }));
    fireEvent.click(within(adjustmentCard("2026-06-05 · rettifica HR +1")).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.deletePresenzeRecoveryAdjustment).toHaveBeenLastCalledWith("token", "a3"));
    expect(await screen.findByRole("button", { name: "Aggiorna rettifica" })).toBeInTheDocument();
  });

  test.each([
    [new Error("save ko"), "save ko"],
    ["boom", "Errore salvataggio rettifica"],
  ])("shows submit errors (%s)", async (failure, message) => {
    await renderPage();
    mocks.createPresenzeRecoveryAdjustment.mockRejectedValueOnce(failure);
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-07-01" } });
    fireEvent.change(screen.getByLabelText("Delta giorni"), { target: { value: "-2" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Motivo" } });
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Nota" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea rettifica" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.createPresenzeRecoveryAdjustment).toHaveBeenCalledWith("token", expect.objectContaining({ kind: "correction", delta_days: -2, note: "Nota" }));
    expect(screen.getByRole("button", { name: "Crea rettifica" })).toBeEnabled();
  });

  test.each([
    [new Error("review ko"), "review ko"],
    ["boom", "Errore revisione rettifica"],
  ])("shows review errors (%s)", async (failure, message) => {
    await renderPage();
    mocks.reviewPresenzeRecoveryAdjustment.mockRejectedValueOnce(failure);
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Approva" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test.each([
    [new Error("delete ko"), "delete ko"],
    ["boom", "Errore eliminazione rettifica"],
  ])("shows delete errors (%s)", async (failure, message) => {
    await renderPage();
    mocks.deletePresenzeRecoveryAdjustment.mockRejectedValueOnce(failure);
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Elimina" })).toBeEnabled();
  });

  test.each([
    [new Error("dashboard ko"), "dashboard ko"],
    ["boom", "Errore caricamento dashboard recuperi"],
  ])("shows dashboard load errors (%s)", async (failure, message) => {
    mocks.getPresenzeRecoveryDashboard.mockRejectedValue(failure);
    render(<PresenzeRecuperiPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Nessun movimento recuperi")).toBeInTheDocument();
  });

  test.each([
    [new Error("detail ko"), "detail ko"],
    ["boom", "Errore caricamento dettaglio recuperi"],
  ])("shows detail load errors (%s)", async (failure, message) => {
    mocks.listPresenzeRecoveryAdjustments.mockRejectedValue(failure);
    render(<PresenzeRecuperiPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test("shows the detail loading state", async () => {
    const pending = deferred<PresenzeRecoveryAdjustment[]>();
    mocks.listPresenzeRecoveryAdjustments.mockReturnValue(pending.promise);
    render(<PresenzeRecuperiPage />);
    expect(await screen.findByText("Caricamento dettaglio...")).toBeInTheDocument();
    pending.resolve([]);
    expect(await screen.findByText("Festivita soppressa")).toBeInTheDocument();
  });

  test("shows empty states without monitored collaborators", async () => {
    mocks.getPresenzeRecoveryDashboard.mockResolvedValue(dashboardFixture([]));
    render(<PresenzeRecuperiPage />);
    expect(await screen.findByText("Nessun movimento recuperi")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un collaboratore")).toBeInTheDocument();
    expect(screen.getByText("Apri una riga per vedere dettaglio saldi e cronologia.")).toBeInTheDocument();
    expect(screen.getByText("Nessun collaboratore selezionato")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un collaboratore per vedere la cronologia.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea rettifica" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Apri scheda" })).not.toBeInTheDocument();
    expect(mocks.getPresenzeCollaboratorCalendar).not.toHaveBeenCalled();
  });

  test("does not load or mutate without a session token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<PresenzeRecuperiPage />);
    expect(await screen.findByText("Caricamento dashboard recuperi...")).toBeInTheDocument();
    expect(kpiValue("Maturati")).toBe("0");
    expect(kpiValue("Saldi negativi")).toBe("0");
    expect(mocks.getPresenzeRecoveryDashboard).not.toHaveBeenCalled();
  });

  test("ignores actions when the session token disappears", async () => {
    await renderPage();
    mocks.getStoredAccessToken.mockReturnValue(null);

    fireEvent.click(screen.getByRole("button", { name: "Crea rettifica" }));
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Approva" }));
    fireEvent.click(within(adjustmentCard("2026-06-01 · rettifica HR +2")).getByRole("button", { name: "Elimina" }));
    fireEvent.click(screen.getByText("Anna Bianchi"));
    await screen.findByText("E002 · azienda n/d");

    expect(mocks.createPresenzeRecoveryAdjustment).not.toHaveBeenCalled();
    expect(mocks.reviewPresenzeRecoveryAdjustment).not.toHaveBeenCalled();
    expect(mocks.deletePresenzeRecoveryAdjustment).not.toHaveBeenCalled();
    expect(mocks.getPresenzeCollaboratorCalendar).not.toHaveBeenCalledWith("token", "c2", YEAR_START, YEAR_END);
    expect(screen.queryByText("Compila data, motivo e delta giorni intero diverso da zero.")).not.toBeInTheDocument();
  });
});
