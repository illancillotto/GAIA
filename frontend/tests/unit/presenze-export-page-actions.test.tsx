import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeExportPage from "@/app/presenze/export/page";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  listAllPresenzeCollaborators: vi.fn(),
  listPresenzeDailyRecords: vi.fn(),
  listPresenzeXlsmExportJobs: vi.fn(),
  createPresenzeXlsmExportJob: vi.fn(),
  getPresenzeXlsmExportJob: vi.fn(),
  deletePresenzeXlsmExportJob: vi.fn(),
  downloadPresenzeXlsmExportArtifact: vi.fn(),
  listPresenzeStraordinariExportJobs: vi.fn(),
  previewPresenzeStraordinariExport: vi.fn(),
  createPresenzeStraordinariExportJob: vi.fn(),
  getPresenzeStraordinariExportJob: vi.fn(),
  deletePresenzeStraordinariExportJob: vi.fn(),
  downloadPresenzeStraordinariExportArtifact: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.getCurrentUser,
  listAllPresenzeCollaborators: mocks.listAllPresenzeCollaborators,
  listPresenzeDailyRecords: mocks.listPresenzeDailyRecords,
  listPresenzeXlsmExportJobs: mocks.listPresenzeXlsmExportJobs,
  createPresenzeXlsmExportJob: mocks.createPresenzeXlsmExportJob,
  getPresenzeXlsmExportJob: mocks.getPresenzeXlsmExportJob,
  deletePresenzeXlsmExportJob: mocks.deletePresenzeXlsmExportJob,
  downloadPresenzeXlsmExportArtifact: mocks.downloadPresenzeXlsmExportArtifact,
  listPresenzeStraordinariExportJobs: mocks.listPresenzeStraordinariExportJobs,
  previewPresenzeStraordinariExport: mocks.previewPresenzeStraordinariExport,
  createPresenzeStraordinariExportJob: mocks.createPresenzeStraordinariExportJob,
  getPresenzeStraordinariExportJob: mocks.getPresenzeStraordinariExportJob,
  deletePresenzeStraordinariExportJob: mocks.deletePresenzeStraordinariExportJob,
  downloadPresenzeStraordinariExportArtifact: mocks.downloadPresenzeStraordinariExportArtifact,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

const collaborator = {
  id: "collab-1",
  owner_user_id: 1,
  application_user_id: 1,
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
  last_seen_at: "2026-06-04T09:00:00Z",
  created_at: "2026-06-04T09:00:00Z",
  updated_at: "2026-06-04T09:00:00Z",
};

function buildJob(overrides: Record<string, unknown>) {
  return {
    id: "job-1",
    status: "completed",
    requested_by_user_id: 1,
    credential_id: null,
    import_job_id: null,
    period_start: "2026-05-01",
    period_end: "2026-05-31",
    collaborator_limit: 1,
    records_imported: 0,
    records_skipped: 0,
    records_errors: 0,
    json_artifact_path: null,
    worker_log_path: null,
    worker_pid: null,
    attempt_count: 1,
    max_attempts: 1,
    error_detail: null,
    params_json: { mode: "export_xlsm" },
    created_at: "2026-06-04T09:00:00Z",
    started_at: null,
    finished_at: null,
    ...overrides,
  };
}

function buildPreview(items: Array<Record<string, unknown>>) {
  return {
    collaborator,
    period_start: "2026-05-01",
    period_end: "2026-05-31",
    items: items.map((item) => ({
      record_id: "record-1",
      work_date: "2026-05-16",
      motivation: "Intervento impianto",
      start_time: "14:30",
      end_time: "16:30",
      duration_minutes: 120,
      duration_label: "02:00",
      ...item,
    })),
  };
}

function mockSessionUser(role: string) {
  mocks.getCurrentUser.mockResolvedValue({
    id: 1,
    username: "user",
    email: "user@example.local",
    role,
    enabled_modules: ["presenze"],
    is_active: true,
    created_at: "2026-06-04T09:00:00Z",
    updated_at: "2026-06-04T09:00:00Z",
  });
}

function xlsmSection(): HTMLElement {
  return screen.getByText("Ultimi export XLSM").closest("section") as HTMLElement;
}

function straordinariSection(): HTMLElement {
  return screen.getAllByText("Richiesta straordinari")[0].closest("section") as HTMLElement;
}

async function openStraordinariModal() {
  await waitFor(() => expect(screen.getByRole("button", { name: "Compila motivazioni" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Compila motivazioni" }));
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.getStoredAccessToken.mockReturnValue("token");
  mockSessionUser("admin");
  mocks.listAllPresenzeCollaborators.mockResolvedValue([collaborator]);
  mocks.listPresenzeDailyRecords.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 500 });
  mocks.listPresenzeXlsmExportJobs.mockResolvedValue([buildJob({ id: "x-done" })]);
  mocks.listPresenzeStraordinariExportJobs.mockResolvedValue([buildJob({ id: "s-done" })]);
  mocks.previewPresenzeStraordinariExport.mockResolvedValue(buildPreview([{}]));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Presenze export page hero access notice (characterization)", () => {
  test("describes the administrative XLSM workspace for admins", async () => {
    render(<PresenzeExportPage />);

    const title = await screen.findByText("Export XLSM amministrativo");
    const card = title.parentElement as HTMLElement;
    expect(within(card).getByText("Il workspace mantiene anche l'export giornaliere XLSM per il personale amministrativo.")).toBeInTheDocument();
    expect(screen.queryByText("Accesso operatore")).not.toBeInTheDocument();
  });

  test("describes the straordinari-only access for operators", async () => {
    mockSessionUser("operator");
    render(<PresenzeExportPage />);

    await waitFor(() => expect(mocks.listPresenzeStraordinariExportJobs).toHaveBeenCalled());
    const title = screen.getByText("Accesso operatore");
    const card = title.parentElement as HTMLElement;
    expect(within(card).getByText("Puoi generare solo la richiesta straordinari associata al tuo collaboratore GAIA.")).toBeInTheDocument();
    expect(screen.queryByText("Export XLSM amministrativo")).not.toBeInTheDocument();
  });
});

describe("Presenze export page active job banners (characterization)", () => {
  test.each([
    ["pending", "coda"],
    ["running", "lavorazione"],
  ])("shows the straordinari and XLSM banners for a %s job", async (status, phase) => {
    mocks.listPresenzeXlsmExportJobs.mockResolvedValue([buildJob({ id: "x-active", status })]);
    mocks.listPresenzeStraordinariExportJobs.mockResolvedValue([buildJob({ id: "s-active", status })]);
    render(<PresenzeExportPage />);

    expect(await screen.findByText("Generazione in corso")).toBeInTheDocument();
    expect(screen.getByText(`La richiesta straordinari di maggio 2026 e in ${phase}.`)).toBeInTheDocument();
    expect(await screen.findByText("Elaborazione in corso")).toBeInTheDocument();
    expect(within(xlsmSection()).getByText("Elaborazione attiva")).toBeInTheDocument();
  });

  test.each(["completed", "failed", "cancelled"])("shows the idle banners for a %s job", async (status) => {
    mocks.listPresenzeXlsmExportJobs.mockResolvedValue([buildJob({ id: "x-idle", status })]);
    mocks.listPresenzeStraordinariExportJobs.mockResolvedValue([buildJob({ id: "s-idle", status })]);
    render(<PresenzeExportPage />);

    expect(await screen.findByText(/Nessuna richiesta straordinari in corso\./)).toBeInTheDocument();
    expect(await screen.findByText(/Nessuna esportazione in corso\./)).toBeInTheDocument();
    expect(screen.queryByText("Generazione in corso")).not.toBeInTheDocument();
    expect(screen.queryByText("Elaborazione attiva")).not.toBeInTheDocument();
  });
});

type ErrorScenario = {
  name: string;
  fallback: string;
  arrange: (failure: unknown) => void;
  act: () => Promise<void>;
};

const ERROR_SCENARIOS: ErrorScenario[] = [
  {
    name: "collaborators load",
    fallback: "Errore caricamento collaboratori",
    arrange: (failure) => mocks.listAllPresenzeCollaborators.mockRejectedValue(failure),
    act: async () => {},
  },
  {
    name: "monthly preview load",
    fallback: "Errore caricamento preview export",
    arrange: (failure) => mocks.listPresenzeDailyRecords.mockRejectedValue(failure),
    act: async () => {},
  },
  {
    name: "XLSM download",
    fallback: "Errore download export XLSM",
    arrange: (failure) => mocks.downloadPresenzeXlsmExportArtifact.mockRejectedValue(failure),
    act: async () => {
      fireEvent.click(await within(await waitFor(xlsmSection)).findByRole("button", { name: "Scarica file" }));
    },
  },
  {
    name: "XLSM export start",
    fallback: "Errore export XLSM",
    arrange: (failure) => mocks.createPresenzeXlsmExportJob.mockRejectedValue(failure),
    act: async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Avvia export XLSM" }));
    },
  },
  {
    name: "XLSM removal",
    fallback: "Errore eliminazione export XLSM",
    arrange: (failure) => mocks.deletePresenzeXlsmExportJob.mockRejectedValue(failure),
    act: async () => {
      fireEvent.click(await within(await waitFor(xlsmSection)).findByRole("button", { name: "Rimuovi" }));
    },
  },
  {
    name: "straordinari preview load",
    fallback: "Errore caricamento anteprima straordinari",
    arrange: (failure) => mocks.previewPresenzeStraordinariExport.mockRejectedValue(failure),
    act: openStraordinariModal,
  },
  {
    name: "straordinari job creation",
    fallback: "Errore export straordinari",
    arrange: (failure) => mocks.createPresenzeStraordinariExportJob.mockRejectedValue(failure),
    act: async () => {
      await openStraordinariModal();
      fireEvent.click(await screen.findByRole("button", { name: "Genera file straordinari" }));
    },
  },
  {
    name: "straordinari download",
    fallback: "Errore download straordinari",
    arrange: (failure) => mocks.downloadPresenzeStraordinariExportArtifact.mockRejectedValue(failure),
    act: async () => {
      fireEvent.click(await within(straordinariSection()).findByRole("button", { name: "Scarica file" }));
    },
  },
  {
    name: "straordinari removal",
    fallback: "Errore eliminazione export straordinari",
    arrange: (failure) => mocks.deletePresenzeStraordinariExportJob.mockRejectedValue(failure),
    act: async () => {
      fireEvent.click(await within(straordinariSection()).findByRole("button", { name: "Rimuovi" }));
    },
  },
];

describe("Presenze export page error messages (characterization)", () => {
  test.each(ERROR_SCENARIOS)("shows the Error message for the $name failure", async (scenario) => {
    scenario.arrange(new Error(`boom ${scenario.name}`));
    render(<PresenzeExportPage />);
    await scenario.act();

    expect(await screen.findByText(`boom ${scenario.name}`)).toBeInTheDocument();
    expect(screen.queryByText(scenario.fallback)).not.toBeInTheDocument();
  });

  test.each(ERROR_SCENARIOS)("shows the fallback for a non-Error $name failure", async (scenario) => {
    scenario.arrange("not-an-error");
    render(<PresenzeExportPage />);
    await scenario.act();

    expect(await screen.findByText(scenario.fallback)).toBeInTheDocument();
  });

  test("closes the straordinari modal when its preview fails to load", async () => {
    mocks.previewPresenzeStraordinariExport.mockRejectedValue(new Error("preview down"));
    render(<PresenzeExportPage />);
    await openStraordinariModal();

    expect(await screen.findByText("preview down")).toBeInTheDocument();
    expect(screen.queryByText("Motivazioni straordinari")).not.toBeInTheDocument();
  });
});

describe("Presenze export page straordinari motivations modal (characterization)", () => {
  function modal(): HTMLElement {
    return screen.getByText("Motivazioni straordinari").closest(".fixed") as HTMLElement;
  }

  test("shows the loading state while the candidate days are fetched", async () => {
    let resolvePreview: (value: unknown) => void = () => {};
    mocks.previewPresenzeStraordinariExport.mockReturnValue(
      new Promise((resolve) => {
        resolvePreview = resolve;
      }),
    );
    render(<PresenzeExportPage />);
    await openStraordinariModal();

    expect(await within(modal()).findByText("Caricamento giornate candidate...")).toBeInTheDocument();
    expect(within(modal()).getByRole("heading", { level: 2 })).toHaveTextContent(/2026/);
    expect(within(modal()).getByRole("button", { name: "Genera file straordinari" })).toBeDisabled();
    await act(async () => {
      resolvePreview(buildPreview([]));
    });
    expect(within(modal()).queryByText("Caricamento giornate candidate...")).not.toBeInTheDocument();
  });

  test("shows the empty state when no candidate day is returned", async () => {
    mocks.previewPresenzeStraordinariExport.mockResolvedValue(buildPreview([]));
    render(<PresenzeExportPage />);
    await openStraordinariModal();

    expect(await within(modal()).findByText("Nessuna giornata candidata")).toBeInTheDocument();
    expect(within(modal()).getByText(/Nel mese precedente non risultano giornate con extra effettivo/)).toBeInTheDocument();
    expect(within(modal()).getByRole("button", { name: "Genera file straordinari" })).toBeDisabled();
  });

  test("lists candidate days, edits only the targeted motivation and closes", async () => {
    mocks.previewPresenzeStraordinariExport.mockResolvedValue(
      buildPreview([
        { record_id: "record-1", motivation: "Prima" },
        { record_id: "record-2", work_date: "2026-05-17", motivation: "Seconda", start_time: null, duration_label: "01:15" },
        { record_id: "record-3", work_date: "2026-05-18", motivation: "Terza", end_time: null, duration_label: "00:30" },
      ]),
    );
    render(<PresenzeExportPage />);
    await openStraordinariModal();

    const dialog = modal();
    expect(await within(dialog).findByText("1854 · 3 giornate candidate")).toBeInTheDocument();
    expect(within(dialog).getByText("AMADU SALVATORE")).toBeInTheDocument();
    expect(within(dialog).getByText("2026-05-16")).toBeInTheDocument();
    expect(within(dialog).getByText("14:30 - 16:30")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Orario da verificare")).toHaveLength(2);
    expect(within(dialog).getByText("01:15")).toBeInTheDocument();
    expect(within(dialog).getAllByPlaceholderText("Compila la motivazione della giornata")).toHaveLength(3);

    fireEvent.change(within(dialog).getByDisplayValue("Seconda"), { target: { value: "Seconda aggiornata" } });
    expect(within(dialog).getByDisplayValue("Prima")).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("Seconda aggiornata")).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("Terza")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Motivazioni straordinari")).not.toBeInTheDocument();
  });

  test("locks the modal while the straordinari job is being created", async () => {
    let resolveCreate: (value: unknown) => void = () => {};
    mocks.createPresenzeStraordinariExportJob.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    mocks.getPresenzeStraordinariExportJob.mockResolvedValue(buildJob({ id: "s-new", status: "pending" }));
    render(<PresenzeExportPage />);
    await openStraordinariModal();

    fireEvent.click(await within(modal()).findByRole("button", { name: "Genera file straordinari" }));
    const submitting = await within(modal()).findByRole("button", { name: "Generazione..." });
    expect(submitting).toBeDisabled();
    expect(within(modal()).getByRole("button", { name: "Chiudi" })).toBeDisabled();

    await act(async () => {
      resolveCreate(buildJob({ id: "s-new", status: "pending" }));
    });
    await waitFor(() => expect(screen.queryByText("Motivazioni straordinari")).not.toBeInTheDocument());
    expect(mocks.createPresenzeStraordinariExportJob).toHaveBeenCalledWith("token", {
      collaborator_id: "collab-1",
      items: [{ record_id: "record-1", motivation: "Intervento impianto" }],
    });
  });
});
