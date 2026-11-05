import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniCapacitasWorkspace } from "@/components/elaborazioni/capacitas-workspace";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  list: vi.fn(),
  createTerreni: vi.fn(),
  createHistory: vi.fn(),
  authError: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({
  listCapacitasCredentials: mocks.list,
  listCapacitasTerreniJobs: mocks.list,
  listCapacitasParticelleSyncJobs: mocks.list,
  listCapacitasAnagraficaHistoryJobs: mocks.list,
  listCapacitasInCassSyncJobs: mocks.list,
  createCapacitasTerreniJob: mocks.createTerreni,
  createCapacitasAnagraficaHistoryJob: mocks.createHistory,
  isAuthError: mocks.authError,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({ ElaborazioneWorkspaceModal: () => null }));

const SUBJECT = "00000000-0000-4000-8000-000000000001";

function chooseCsv(contents: string) {
  const file = new File([contents], "batch.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: vi.fn().mockResolvedValue(contents) });
  fireEvent.change(screen.getByLabelText("File batch"), { target: { files: [file] } });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("session-token");
  mocks.list.mockResolvedValue([]);
  mocks.authError.mockReturnValue(false);
  mocks.createTerreni.mockResolvedValue({ id: 5 });
});

afterEach(() => cleanup());

describe("Capacitas batch import file reading characterization (R1095)", () => {
  test.each([
    [
      "the last raw header wins among headers that normalize to the same column",
      " Comune ,comune,foglio,particella\nfirst,second,1,2",
      { label: "second 1/2", comune: "second", sezione: "", foglio: "1", particella: "2", sub: "" },
    ],
    [
      "alias order picks comune before frazione and particella before mappale",
      "frazione,comune,mappale,particella,foglio\nF,C,9,2,1",
      { label: "C 1/2", comune: "C", sezione: "", foglio: "1", particella: "2", sub: "" },
    ],
    [
      "sub and sezione columns are read through their aliases",
      "comune,foglio,particella,SUBALTERNO,Sezione\nUras,1,2,7,B",
      { label: "Uras 1/2/7", comune: "Uras", sezione: "B", foglio: "1", particella: "2", sub: "7" },
    ],
  ])("Terreni: %s", async (_title, contents, item) => {
    render(<ElaborazioniCapacitasWorkspace embedded initialSection="terreni" />);
    await waitFor(() => expect(screen.getByText("Nessun job registrato")).toBeInTheDocument());
    chooseCsv(contents);
    await waitFor(() => expect(screen.getByRole("button", { name: "Avvia job batch" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Avvia job batch" }));
    await waitFor(() => expect(mocks.createTerreni).toHaveBeenCalledWith("session-token", expect.objectContaining({ items: [item] })));
  });

  test("Terreni: a row with only sub is not skipped and reports its file row number", async () => {
    render(<ElaborazioniCapacitasWorkspace embedded initialSection="terreni" />);
    await waitFor(() => expect(screen.getByText("Nessun job registrato")).toBeInTheDocument());
    chooseCsv("comune,foglio,particella,sub\nUras,1,2,\n,,,5");
    expect((await screen.findAllByText("Riga 3 non valida: servono comune, foglio e particella.")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Avvia job batch" })).toBeDisabled();
    expect(mocks.createTerreni).not.toHaveBeenCalled();
  });

  test("Storico: normalized headers resolve both columns and the last duplicate raw header wins", async () => {
    render(<ElaborazioniCapacitasWorkspace embedded initialSection="storico" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Batch da file" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Batch da file" }));
    chooseCsv(` Subject ID ,IDXANA,idxana\n${SUBJECT},ignored,X1\n , ,\n,first,`);
    await screen.findByText("File storico caricato: 1 righe pronte per l'import.");
    expect(screen.getByText("1 righe pronte · 2 vuote saltate")).toBeInTheDocument();
  });
});
