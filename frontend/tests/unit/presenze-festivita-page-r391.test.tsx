import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeFestivitaPage from "@/app/presenze/festivita/page";
import type { PresenzeHoliday } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  listPresenzeHolidays: vi.fn(),
  bootstrapPresenzeHolidays: vi.fn(),
  createPresenzeHoliday: vi.fn(),
  updatePresenzeHoliday: vi.fn(),
  deletePresenzeHoliday: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  bootstrapPresenzeHolidays: mocks.bootstrapPresenzeHolidays,
  createPresenzeHoliday: mocks.createPresenzeHoliday,
  deletePresenzeHoliday: mocks.deletePresenzeHoliday,
  listPresenzeHolidays: mocks.listPresenzeHolidays,
  updatePresenzeHoliday: mocks.updatePresenzeHoliday,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

const fixture: PresenzeHoliday[] = [
  {
    id: 1,
    holiday_date: "2026-05-01",
    label: "Festa del lavoro",
    company_code: null,
    holiday_kind: "ordinary",
    is_workday_override: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 2,
    holiday_date: "2026-11-04",
    label: "Unita nazionale",
    company_code: null,
    holiday_kind: "suppressed",
    is_workday_override: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 3,
    holiday_date: "2026-12-08",
    label: "Immacolata lavorativa",
    company_code: null,
    holiday_kind: "working_override",
    is_workday_override: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

async function waitForLoads(expectedCalls: number) {
  await waitFor(() => expect(mocks.listPresenzeHolidays).toHaveBeenCalledTimes(expectedCalls));
  await waitFor(() => expect(screen.queryByText("Caricamento festivita...")).not.toBeInTheDocument());
  expect(screen.queryByText("Caricamento eccezioni...")).not.toBeInTheDocument();
  expect(screen.queryByText("Caricamento override...")).not.toBeInTheDocument();
}

function fillCreate(kind: string) {
  fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-06-02" } });
  fireEvent.change(screen.getByLabelText("Etichetta"), { target: { value: "  Patronale  " } });
  fireEvent.change(screen.getByLabelText("Company code"), { target: { value: "   " } });
  fireEvent.change(screen.getByLabelText("Tipo giornata"), { target: { value: kind } });
}

describe("Presenze festivita page R391 characterization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.listPresenzeHolidays.mockResolvedValue(fixture);
    mocks.createPresenzeHoliday.mockResolvedValue(fixture[0]);
    mocks.updatePresenzeHoliday.mockResolvedValue(fixture[0]);
    mocks.deletePresenzeHoliday.mockResolvedValue(undefined);
    mocks.bootstrapPresenzeHolidays.mockResolvedValue({ year: 2026, created: 0, items: [] });
  });

  test.each([
    ["ordinary", "Giornata festiva aggiunta."],
    ["suppressed", "Festivita soppressa aggiunta."],
    ["working_override", "Override lavorativo aggiunto."],
  ])("create %s shows its success copy after the reload completes", async (kind, message) => {
    render(<PresenzeFestivitaPage />);
    await waitForLoads(1);
    fillCreate(kind);
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi voce" }));
    await waitForLoads(2);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(mocks.createPresenzeHoliday).toHaveBeenCalledWith("token", {
      holiday_date: "2026-06-02",
      label: "Patronale",
      company_code: null,
      holiday_kind: kind,
    });
    expect(mocks.updatePresenzeHoliday).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Etichetta")).toHaveValue("");
    expect(screen.getByLabelText("Tipo giornata")).toHaveValue("ordinary");
  });

  test.each([
    [0, 1, "ordinary", "Giornata festiva aggiornata."],
    [1, 2, "suppressed", "Festivita soppressa aggiornata."],
    [2, 3, "working_override", "Override lavorativo aggiornato."],
  ])("update row %i (id %i, %s) shows its success copy after the reload", async (index, id, kind, message) => {
    render(<PresenzeFestivitaPage />);
    await waitForLoads(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Modifica" })[index]);
    fireEvent.click(screen.getByRole("button", { name: "Salva modifica" }));
    await waitForLoads(2);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(mocks.updatePresenzeHoliday).toHaveBeenCalledWith("token", id, expect.objectContaining({ holiday_kind: kind }));
    expect(mocks.createPresenzeHoliday).not.toHaveBeenCalled();
    expect(screen.getByText("Calendario festivita")).toBeInTheDocument();
  });

  test("an edited kind change drives the update copy", async () => {
    render(<PresenzeFestivitaPage />);
    await waitForLoads(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Modifica" })[0]);
    fireEvent.change(screen.getByLabelText("Tipo giornata"), { target: { value: "working_override" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva modifica" }));
    await waitForLoads(2);
    expect(screen.getByText("Override lavorativo aggiornato.")).toBeInTheDocument();
    expect(mocks.updatePresenzeHoliday).toHaveBeenCalledWith("token", 1, expect.objectContaining({ holiday_kind: "working_override" }));
  });

  test.each([
    ["Error", new Error("errore tipizzato"), "errore tipizzato"],
    ["non-Error", { message: "ignorato" }, "Errore salvataggio festivita"],
  ])("save failure with %s keeps the editor and skips the reload", async (_label, failure, message) => {
    mocks.updatePresenzeHoliday.mockRejectedValueOnce(failure);
    render(<PresenzeFestivitaPage />);
    await waitForLoads(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Modifica" })[1]);
    fireEvent.click(screen.getByRole("button", { name: "Salva modifica" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salva modifica" })).not.toBeDisabled());
    expect(mocks.listPresenzeHolidays).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Modifica festivita")).toBeInTheDocument();
    expect(screen.queryByText("Festivita soppressa aggiornata.")).not.toBeInTheDocument();
  });

  test.each([
    ["Error", new Error("lista ko"), "lista ko"],
    ["non-Error", { message: "ignorato" }, "Errore caricamento festivita giornaliere"],
  ])("load failure with %s shows its message", async (_label, failure, message) => {
    mocks.listPresenzeHolidays.mockRejectedValueOnce(failure);
    render(<PresenzeFestivitaPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitForLoads(1);
    expect(screen.getByText("Nessuna festivita configurata")).toBeInTheDocument();
  });

  test.each([
    ["Error", new Error("boot ko"), "boot ko"],
    ["non-Error", { message: "ignorato" }, "Errore bootstrap festivita"],
  ])("bootstrap failure with %s shows its message", async (_label, failure, message) => {
    mocks.bootstrapPresenzeHolidays.mockRejectedValueOnce(failure);
    render(<PresenzeFestivitaPage />);
    await waitForLoads(1);
    fireEvent.click(screen.getByRole("button", { name: "Bootstrap anno" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Bootstrap anno" })).not.toBeDisabled());
    expect(mocks.listPresenzeHolidays).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["Error", new Error("del ko"), "del ko"],
    ["non-Error", { message: "ignorato" }, "Errore eliminazione festivita"],
  ])("delete failure with %s shows its message", async (_label, failure, message) => {
    mocks.deletePresenzeHoliday.mockRejectedValueOnce(failure);
    render(<PresenzeFestivitaPage />);
    await waitForLoads(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Elimina" })[0]);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Elimina" })[0]).not.toBeDisabled());
    expect(mocks.listPresenzeHolidays).toHaveBeenCalledTimes(1);
  });
});
