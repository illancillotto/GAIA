import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzePage from "@/app/presenze/page";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getPresenzeDashboardWorkspace: vi.fn(),
  listPresenzeCollaborators: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getPresenzeDashboardWorkspace: mocks.getPresenzeDashboardWorkspace,
  listPresenzeCollaborators: mocks.listPresenzeCollaborators,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

function buildJob(status: string) {
  return {
    id: 7,
    status,
    period_start: "2025-02-01",
    period_end: "2025-02-28",
    records_imported: 3,
    records_errors: 1,
    params_json: null,
  };
}

function buildWorkspace(jobs: ReturnType<typeof buildJob>[]) {
  return {
    summary: null,
    review_cases: [],
    sync_jobs: jobs,
    recent_collaborators: [],
  };
}

function noticeCardClassName(title: string): string {
  const titleNode = screen.getByText(title);
  return (titleNode.parentElement as HTMLElement).className;
}

describe("PresenzePage latest sync notice", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
  });

  test.each([
    ["completed", "Ultima sync completata", "border-emerald-200"],
    ["failed", "Ultima sync: failed", "border-red-200"],
    ["running", "Sync in esecuzione", "border-amber-200"],
    ["queued", "Ultima sync: queued", "border-amber-200"],
  ])("maps job status %s to its notice tone", async (status, title, toneClass) => {
    mocks.getPresenzeDashboardWorkspace.mockResolvedValue(buildWorkspace([buildJob(status)]));

    render(<PresenzePage />);

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(noticeCardClassName(title)).toContain(toneClass);
    expect(mocks.getPresenzeDashboardWorkspace).toHaveBeenCalledTimes(1);
  });

  test("uses the warning tone when no sync job is registered", async () => {
    mocks.getPresenzeDashboardWorkspace.mockResolvedValue(buildWorkspace([]));

    render(<PresenzePage />);

    expect(await screen.findByText("Nessun job disponibile.")).toBeInTheDocument();
    expect(mocks.getPresenzeDashboardWorkspace).toHaveBeenCalledTimes(1);
    expect(noticeCardClassName("Nessuna sync registrata")).toContain("border-amber-200");
  });

  test("labels the sync history entry with the job period month", async () => {
    mocks.getPresenzeDashboardWorkspace.mockResolvedValue(buildWorkspace([buildJob("completed")]));

    render(<PresenzePage />);

    expect(await screen.findByText("febbraio 2025")).toBeInTheDocument();
    expect(screen.getByText("completed · importati 3 · errori 1")).toBeInTheDocument();
  });

  test("falls back to the module error text for non-Error rejections", async () => {
    mocks.getPresenzeDashboardWorkspace.mockRejectedValue("boom");

    render(<PresenzePage />);

    expect(await screen.findByText("Errore caricamento modulo Giornaliere")).toBeInTheDocument();
  });

  test("shows the Error message when the workspace load fails", async () => {
    mocks.getPresenzeDashboardWorkspace.mockRejectedValue(new Error("workspace non disponibile"));

    render(<PresenzePage />);

    expect(await screen.findByText("workspace non disponibile")).toBeInTheDocument();
  });
});
