import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniBonificaSyncWorkspace } from "@/components/elaborazioni/bonifica-sync-workspace";
import type { BonificaOristaneseCredential, BonificaSyncEntityStatus, CurrentUser } from "@/types/api";

const apiMocks = vi.hoisted(() => ({
  deleteBonificaSyncJob: vi.fn(),
  getBonificaSyncStatus: vi.fn(),
  getCurrentUser: vi.fn(),
  listBonificaOristaneseCredentials: vi.fn(),
  runBonificaSync: vi.fn(),
}));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const RUN_AT = "2026-10-21T08:00:00Z";
const AFTER = "2026-10-21T08:00:05Z";
const BEFORE = "2026-10-21T07:59:59Z";

function entityStatus(entity: string, overrides: Partial<BonificaSyncEntityStatus> = {}): BonificaSyncEntityStatus {
  return {
    job_id: `job-${entity}`,
    entity,
    status: "never",
    last_started_at: null,
    last_finished_at: null,
    records_synced: null,
    records_skipped: null,
    records_errors: null,
    error_detail: null,
    params_json: null,
    ...overrides,
  };
}

function statusResponse(...items: BonificaSyncEntityStatus[]) {
  return { entities: Object.fromEntries(items.map((item) => [item.entity, item])) };
}

function entityCheckbox(label: string): HTMLInputElement {
  return within(screen.getByText(label, { selector: "label span.font-medium" }).closest("label") as HTMLElement).getByRole("checkbox") as HTMLInputElement;
}

function progressPanel(): HTMLElement {
  return screen.getByText("Progress sync").closest("div.rounded-2xl") as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role: "admin" } as unknown as CurrentUser);
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("progress della sync avviata (H04b)", () => {
  test("conta come chiuse solo le entity selezionate completate/fallite avviate dall'inizio del run in poi", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date(RUN_AT));
    apiMocks.getBonificaSyncStatus.mockResolvedValue(statusResponse());
    render(<ElaborazioniBonificaSyncWorkspace embedded />);
    await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());

    for (const label of [
      "Tipologie segnalazione",
      "Segnalazioni",
      "Automezzi e attrezzature",
      "Registro rifornimenti",
      "Prese in carico automezzi",
      "Operatori WhiteCompany (NO consorziati)",
      "Aree territoriali",
      "Organigrammi",
    ]) {
      fireEvent.click(entityCheckbox(label));
    }

    apiMocks.runBonificaSync.mockResolvedValueOnce({ jobs: {} });
    apiMocks.getBonificaSyncStatus.mockResolvedValue(
      statusResponse(
        entityStatus("reports", { status: "completed", last_started_at: RUN_AT }),
        entityStatus("report_types", { status: "failed", last_started_at: AFTER }),
        entityStatus("vehicles", { status: "completed", last_started_at: BEFORE }),
        entityStatus("refuels", { status: "completed", last_started_at: null }),
        entityStatus("taken_charge", { status: "failed", last_started_at: "not-a-date" }),
        entityStatus("users", { status: "running", last_started_at: AFTER }),
        entityStatus("org_charts", { status: "queued", last_started_at: AFTER }),
        entityStatus("consorziati", { status: "completed", last_started_at: AFTER }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await waitFor(() => expect(screen.getByText("Sync avviata.")).toBeInTheDocument());

    expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", {
      entities: ["report_types", "reports", "vehicles", "refuels", "taken_charge", "users", "areas", "org_charts"],
      date_from: null,
      date_to: null,
    });
    expect(screen.getByText("Avvio sync WhiteCompany su 8 entity.")).toBeInTheDocument();
    await waitFor(() => expect(within(progressPanel()).getByText("25%")).toBeInTheDocument());
    expect(within(progressPanel()).getByText("2", { selector: "span.font-semibold" }).parentElement).toHaveTextContent("2 / 8 entity chiuse");
    expect(within(progressPanel()).getByText("In corso: users")).toBeInTheDocument();
    expect(screen.queryByText(/Sync completata/)).not.toBeInTheDocument();

    apiMocks.getBonificaSyncStatus.mockResolvedValue(
      statusResponse(
        ...["report_types", "reports", "vehicles", "refuels", "taken_charge", "users", "areas", "org_charts"].map((key) =>
          entityStatus(key, { status: key === "areas" ? "failed" : "completed", last_started_at: AFTER }),
        ),
      ),
    );
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    await waitFor(() => expect(screen.getByText("Sync completata: 8/8 entity chiuse.")).toBeInTheDocument());
    expect(within(progressPanel()).getByText("100%")).toBeInTheDocument();
  });
});
