import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniCapacitasWorkspace } from "@/components/elaborazioni/capacitas-workspace";
import type { CapacitasSection } from "@/components/elaborazioni/capacitas-workspace";

const mocks = vi.hoisted(() => ({
  token: vi.fn<() => string | null>(),
  credentials: vi.fn(),
  terreniJobs: vi.fn(),
  particelleJobs: vi.fn(),
  historyJobs: vi.fn(),
  incassJobs: vi.fn(),
  createParticelle: vi.fn(),
  createHistory: vi.fn(),
  createIncass: vi.fn(),
  authError: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({
  listCapacitasCredentials: mocks.credentials,
  listCapacitasTerreniJobs: mocks.terreniJobs,
  listCapacitasParticelleSyncJobs: mocks.particelleJobs,
  listCapacitasAnagraficaHistoryJobs: mocks.historyJobs,
  listCapacitasInCassSyncJobs: mocks.incassJobs,
  createCapacitasParticelleSyncJob: mocks.createParticelle,
  createCapacitasAnagraficaHistoryJob: mocks.createHistory,
  createCapacitasInCassSyncJob: mocks.createIncass,
  isAuthError: mocks.authError,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({
  ElaborazioneWorkspaceModal: () => null,
}));

const ERROR_CLASS = "rounded-2xl border border-rose-100 bg-rose-50/70 px-4 py-3 text-sm text-rose-800";
const STATUS_CLASS = "rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800";

interface SectionCase {
  section: CapacitasSection;
  list: () => ReturnType<typeof vi.fn>;
  expired: string;
  resume: string;
  succeed: () => Promise<void>;
  status: string;
}

const sections: SectionCase[] = [
  {
    section: "particelle",
    list: () => mocks.particelleJobs,
    expired: "Sessione GAIA scaduta: il monitor particelle si ferma, ma i job backend gia avviati possono continuare.",
    resume: "Rientra in GAIA per riprendere il polling della sync progressiva particelle.",
    succeed: async () => {
      mocks.createParticelle.mockResolvedValueOnce({ id: 91 });
      fireEvent.click(screen.getByRole("button", { name: "Avvia sync progressiva" }));
      await waitFor(() => expect(mocks.createParticelle).toHaveBeenCalledTimes(1));
    },
    status: "Job progressivo particelle #91 creato in velocita standard con 1 worker e avviato in background.",
  },
  {
    section: "storico",
    list: () => mocks.historyJobs,
    expired: "Sessione GAIA scaduta: il monitor storico si ferma, ma i job backend gia avviati possono continuare.",
    resume: "Rientra in GAIA per riprendere il polling del monitor storico anagrafico.",
    succeed: async () => {
      mocks.createHistory.mockResolvedValueOnce({ id: 92 });
      fireEvent.change(screen.getByLabelText("Lista subject_id"), { target: { value: "S-1" } });
      fireEvent.click(screen.getByRole("button", { name: "Avvia import storico" }));
      await waitFor(() => expect(mocks.createHistory).toHaveBeenCalledTimes(1));
    },
    status: "Job storico #92 creato con 1 righe e avviato in background.",
  },
  {
    section: "incass",
    list: () => mocks.incassJobs,
    expired: "Sessione GAIA scaduta: il monitor avvisi si ferma, ma i job backend gia avviati possono continuare.",
    resume: "Rientra in GAIA per riprendere il polling del monitor avvisi.",
    succeed: async () => {
      mocks.createIncass.mockResolvedValueOnce({ id: 93 });
      fireEvent.click(screen.getByRole("button", { name: "Avvia sync avvisi" }));
      await waitFor(() => expect(mocks.createIncass).toHaveBeenCalledTimes(1));
    },
    status: "Job avvisi #93 creato e avviato in background.",
  },
];

function feedbackBoxes(container: HTMLElement) {
  return {
    errors: Array.from(container.querySelectorAll("div")).filter((node) => node.className === ERROR_CLASS),
    statuses: Array.from(container.querySelectorAll("div")).filter((node) => node.className === STATUS_CLASS),
  };
}

beforeEach(() => {
  mocks.token.mockReturnValue("session-token");
  mocks.credentials.mockResolvedValue([]);
  mocks.terreniJobs.mockResolvedValue([]);
  mocks.particelleJobs.mockResolvedValue([]);
  mocks.historyJobs.mockResolvedValue([]);
  mocks.incassJobs.mockResolvedValue([]);
  mocks.authError.mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe.each(sections)("Capacitas $section section feedback", (current) => {
  test("renders error then status as adjacent plain boxes when both are set", async () => {
    mocks.token.mockReturnValue(null);
    const { container } = render(<ElaborazioniCapacitasWorkspace initialSection={current.section} />);

    const errorBox = await screen.findByText(current.expired, { selector: "div" });
    const statusBox = screen.getByText(current.resume, { selector: "div" });
    expect(errorBox.className).toBe(ERROR_CLASS);
    expect(statusBox.className).toBe(STATUS_CLASS);
    expect(errorBox.childNodes).toHaveLength(1);
    expect(statusBox.childNodes).toHaveLength(1);
    expect(errorBox.nextElementSibling).toBe(statusBox);
    expect(errorBox.parentElement?.className).toBe("space-y-6 p-6");
    expect(statusBox.nextElementSibling?.className).toBe("flex flex-wrap items-center gap-3");
    const boxes = feedbackBoxes(container);
    expect(boxes.errors).toEqual([errorBox]);
    expect(boxes.statuses).toEqual([statusBox]);
  });

  test("renders only the error box when the status message is empty", async () => {
    current.list().mockRejectedValueOnce(new Error(`boom ${current.section}`));
    const { container } = render(<ElaborazioniCapacitasWorkspace initialSection={current.section} />);

    const errorBox = await screen.findByText(`boom ${current.section}`, { selector: "div" });
    expect(errorBox.className).toBe(ERROR_CLASS);
    expect(errorBox.nextElementSibling?.className).toBe("flex flex-wrap items-center gap-3");
    expect(feedbackBoxes(container)).toEqual({ errors: [errorBox], statuses: [] });
  });

  test("renders only the status box when the error is empty", async () => {
    const { container } = render(<ElaborazioniCapacitasWorkspace initialSection={current.section} />);
    await waitFor(() => expect(current.list()).toHaveBeenCalled());

    await current.succeed();

    const statusBox = await screen.findByText(current.status, { selector: "div" });
    expect(statusBox.className).toBe(STATUS_CLASS);
    expect(statusBox.previousElementSibling?.className).not.toBe(ERROR_CLASS);
    expect(statusBox.nextElementSibling?.className).toBe("flex flex-wrap items-center gap-3");
    expect(feedbackBoxes(container)).toEqual({ errors: [], statuses: [statusBox] });
  });

  test("renders no feedback box when error and status are empty", async () => {
    const { container } = render(<ElaborazioniCapacitasWorkspace initialSection={current.section} />);
    await waitFor(() => expect(current.list()).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText(/^Caricamento job/)).not.toBeInTheDocument());

    expect(feedbackBoxes(container)).toEqual({ errors: [], statuses: [] });
  });
});
