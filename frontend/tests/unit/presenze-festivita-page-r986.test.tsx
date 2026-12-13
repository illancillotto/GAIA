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

function holiday(id: number, label: string, kind: PresenzeHoliday["holiday_kind"]): PresenzeHoliday {
  return {
    id,
    holiday_date: "2026-05-01",
    label,
    company_code: null,
    holiday_kind: kind,
    is_workday_override: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

const fixture: PresenzeHoliday[] = [holiday(1, "Festa del lavoro", "ordinary"), holiday(2, "Patrono", "ordinary")];

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function renderLoaded() {
  render(<PresenzeFestivitaPage />);
  await screen.findAllByRole("button", { name: "Modifica" });
}

describe("Presenze festivita page R986 action flow characterization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.listPresenzeHolidays.mockResolvedValue(fixture);
    mocks.createPresenzeHoliday.mockResolvedValue(fixture[0]);
    mocks.updatePresenzeHoliday.mockResolvedValue(fixture[0]);
    mocks.deletePresenzeHoliday.mockResolvedValue(undefined);
    mocks.bootstrapPresenzeHolidays.mockResolvedValue({ year: 2026, created: 3, items: [] });
  });

  test("an invalid submit without a token shows no validation error and calls no API", async () => {
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi voce" }));
    expect(screen.queryByText("Compila almeno data ed etichetta.")).not.toBeInTheDocument();
    expect(mocks.createPresenzeHoliday).not.toHaveBeenCalled();
    expect(mocks.updatePresenzeHoliday).not.toHaveBeenCalled();
  });

  test("an invalid submit keeps the previous success banner and does not start saving", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Bootstrap anno" }));
    expect(await screen.findByText("Bootstrap completato: 3 voci inserite o recuperate.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-06-02" } });
    fireEvent.change(screen.getByLabelText("Etichetta"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi voce" }));
    expect(screen.getByText("Compila almeno data ed etichetta.")).toBeInTheDocument();
    expect(screen.getByText("Bootstrap completato: 3 voci inserite o recuperate.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aggiungi voce" })).not.toBeDisabled();
    expect(mocks.createPresenzeHoliday).not.toHaveBeenCalled();
  });

  test("submit clears banners, disables the save button while pending and reloads after success", async () => {
    const pending = deferred<PresenzeHoliday>();
    mocks.createPresenzeHoliday.mockReturnValueOnce(pending.promise);
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi voce" }));
    expect(screen.getByText("Compila almeno data ed etichetta.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-06-02" } });
    fireEvent.change(screen.getByLabelText("Etichetta"), { target: { value: "Patronale" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi voce" }));
    expect(screen.getByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(screen.queryByText("Compila almeno data ed etichetta.")).not.toBeInTheDocument();
    expect(mocks.listPresenzeHolidays).toHaveBeenCalledTimes(1);

    pending.resolve(fixture[0]);
    expect(await screen.findByText("Giornata festiva aggiunta.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.listPresenzeHolidays).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Aggiungi voce" })).not.toBeDisabled());
  });

  test("bootstrap clears the previous success while pending and passes the normalized year", async () => {
    const pending = deferred<{ year: number; created: number; items: PresenzeHoliday[] }>();
    await renderLoaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Elimina" })[0]);
    expect(await screen.findByText("Voce eliminata.")).toBeInTheDocument();

    mocks.bootstrapPresenzeHolidays.mockReturnValueOnce(pending.promise);
    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: "2024" } });
    await waitFor(() => expect(mocks.listPresenzeHolidays).toHaveBeenLastCalledWith("token", 2024));
    fireEvent.click(screen.getByRole("button", { name: "Bootstrap anno" }));
    expect(screen.getByRole("button", { name: "Bootstrap..." })).toBeDisabled();
    expect(screen.queryByText("Voce eliminata.")).not.toBeInTheDocument();
    expect(mocks.bootstrapPresenzeHolidays).toHaveBeenCalledWith("token", 2024);

    pending.resolve({ year: 2024, created: 5, items: [] });
    expect(await screen.findByText("Bootstrap completato: 5 voci inserite o recuperate.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Bootstrap anno" })).not.toBeDisabled());
  });

  test("deleting a row other than the edited one keeps the editor open", async () => {
    await renderLoaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Modifica" })[1]);
    expect(screen.getByLabelText("Etichetta")).toHaveValue("Patrono");

    fireEvent.click(screen.getAllByRole("button", { name: "Elimina" })[0]);
    expect(await screen.findByText("Voce eliminata.")).toBeInTheDocument();
    expect(mocks.deletePresenzeHoliday).toHaveBeenCalledWith("token", 1);
    expect(screen.getByText("Modifica festivita")).toBeInTheDocument();
    expect(screen.getByLabelText("Etichetta")).toHaveValue("Patrono");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Elimina" })[0]).not.toBeDisabled());
  });
});
