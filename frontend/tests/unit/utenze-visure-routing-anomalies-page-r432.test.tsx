import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeVisureRoutingAnomaliesPage from "@/app/utenze/visure-routing-anomalies/page";
import type { UtenzeVisuraRoutingAnomaly, UtenzeVisuraRoutingAnomalyListResponse } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getUtenzeVisureRoutingAnomalies: vi.fn(),
  resolveUtenzeVisureRoutingAnomaly: vi.fn(),
  role: { value: "admin" },
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getUtenzeVisureRoutingAnomalies: mocks.getUtenzeVisureRoutingAnomalies,
  resolveUtenzeVisureRoutingAnomaly: mocks.resolveUtenzeVisureRoutingAnomaly,
}));

vi.mock("@/components/utenze/utenze-module-page", () => ({
  UtenzeModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb: string;
    children: (context: { token: string; currentUser: { role: string } }) => ReactNode;
  }) => (
    <main data-testid="module-page" data-title={title} data-description={description} data-breadcrumb={breadcrumb}>
      {children({ token: "token-1", currentUser: { role: mocks.role.value } })}
    </main>
  ),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeItem(overrides: Partial<UtenzeVisuraRoutingAnomaly> = {}): UtenzeVisuraRoutingAnomaly {
  return {
    id: "a-1",
    source_path: "/public/visure/file.pdf",
    filename: "file.pdf",
    identifier: null,
    identifier_kind: null,
    reason: "invalid_filename",
    details_json: null,
    occurrences: 2,
    resolved_at: null,
    created_at: "not-a-date-created",
    updated_at: "not-a-date-updated",
    ...overrides,
  };
}

function makeResponse(
  items: UtenzeVisuraRoutingAnomaly[],
  overrides: Partial<UtenzeVisuraRoutingAnomalyListResponse> = {},
): UtenzeVisuraRoutingAnomalyListResponse {
  return { items, total: items.length, unresolved: 1, resolved: 0, page: 1, page_size: 25, ...overrides };
}

beforeEach(() => {
  mocks.role.value = "admin";
  mocks.getUtenzeVisureRoutingAnomalies.mockReset();
  mocks.resolveUtenzeVisureRoutingAnomaly.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("UtenzeVisureRoutingAnomaliesPage (R432 characterization)", () => {
  test("passes the module page props and gates non-admin users without loading", () => {
    mocks.role.value = "operator";
    render(<UtenzeVisureRoutingAnomaliesPage />);

    const shell = screen.getByTestId("module-page");
    expect(shell.dataset.title).toBe("Anomalie visure");
    expect(shell.dataset.description).toBe("Controllo amministrativo sui file visure rimasti fuori dalla cartella utente corretta.");
    expect(shell.dataset.breadcrumb).toBe("Utenze / Anomalie visure");
    expect(screen.getByText("Accesso riservato")).toBeTruthy();
    expect(
      screen.getByText("Le anomalie di routing visure possono essere consultate e risolte solo da amministratori."),
    ).toBeTruthy();
    expect(mocks.getUtenzeVisureRoutingAnomalies).not.toHaveBeenCalled();
  });

  test("shows the loading placeholders, then the empty state for super_admin", async () => {
    mocks.role.value = "super_admin";
    const pending = deferred<UtenzeVisuraRoutingAnomalyListResponse>();
    mocks.getUtenzeVisureRoutingAnomalies.mockReturnValueOnce(pending.promise);
    render(<UtenzeVisureRoutingAnomaliesPage />);

    expect(screen.getByText("Caricamento anomalie in corso...")).toBeTruthy();
    expect(screen.getByText("Aggiorno...")).toBeTruthy();
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(screen.getByText("Pagina 1 di 1")).toBeTruthy();
    expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenCalledWith("token-1", {
      resolved: false,
      search: undefined,
      page: 1,
      pageSize: 25,
    });

    pending.resolve(makeResponse([], { total: 0, unresolved: 0, resolved: 4 }));
    expect(await screen.findByText("Nessuna anomalia")).toBeTruthy();
    expect(
      screen.getByText("Il routing delle visure non ha trovato anomalie compatibili con il filtro attivo."),
    ).toBeTruthy();
    expect(screen.getByText("Aggiorna")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Precedente" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Successiva" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("renders every reason label, identifier kind and details format", async () => {
    mocks.getUtenzeVisureRoutingAnomalies.mockResolvedValueOnce(
      makeResponse([
        makeItem({ id: "a-1", reason: "invalid_filename", details_json: null }),
        makeItem({
          id: "a-2",
          reason: "subject_not_found",
          identifier: "RSSMRA80A01H501U",
          identifier_kind: "person",
          details_json: ["uno", 2],
        }),
        makeItem({
          id: "a-3",
          reason: "subject_profile_missing",
          identifier: "01234567890",
          identifier_kind: "company",
          details_json: { cf: "X", missing: null },
        }),
        makeItem({ id: "a-4", reason: "subject_path_unresolved", resolved_at: "resolved-raw" }),
        makeItem({ id: "a-5", reason: "custom_reason" }),
      ]),
    );
    render(<UtenzeVisureRoutingAnomaliesPage />);

    expect(await screen.findByText("Nome file non valido")).toBeTruthy();
    expect(screen.getByText("Soggetto non trovato")).toBeTruthy();
    expect(screen.getByText("Profilo soggetto incompleto")).toBeTruthy();
    expect(screen.getByText("Percorso NAS non risolto")).toBeTruthy();
    expect(screen.getByText("custom_reason")).toBeTruthy();
    expect(screen.getAllByText("Nessun dettaglio aggiuntivo.")).toHaveLength(3);
    expect(screen.getByText("uno · 2")).toBeTruthy();
    expect(screen.getByText("cf: X · missing: —")).toBeTruthy();
    expect(screen.getByText("CF RSSMRA80A01H501U")).toBeTruthy();
    expect(screen.getByText("P.IVA/CF azienda 01234567890")).toBeTruthy();
    expect(screen.getByText("Risolta")).toBeTruthy();
    expect(screen.getAllByText("Aperta")).toHaveLength(4);
    expect(screen.getByText("Risolta: resolved-raw")).toBeTruthy();
    expect(screen.getAllByText("Risolta: No")).toHaveLength(4);
    expect(screen.getAllByText("Occorrenze: 2")).toHaveLength(5);
    expect(screen.getAllByText("Creata: not-a-date-created")).toHaveLength(5);
    expect(screen.getAllByText("Aggiornata: not-a-date-updated")).toHaveLength(5);
    expect(screen.getAllByRole("button", { name: "Segna risolta" })).toHaveLength(4);
    expect(screen.getAllByRole("link", { name: "Import utenze" })[0].getAttribute("href")).toBe("/utenze/import");
  });

  test("reports load errors with the Error message or the fallback", async () => {
    mocks.getUtenzeVisureRoutingAnomalies.mockRejectedValueOnce(new Error("boom load")).mockRejectedValueOnce("raw");
    render(<UtenzeVisureRoutingAnomaliesPage />);
    expect(await screen.findByText("boom load")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByText("Errore caricamento anomalie visure")).toBeTruthy();
    expect(screen.queryByText("boom load")).toBeNull();
    expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenCalledTimes(2);
  });

  test("resolves an anomaly, reloads, and reports resolve errors", async () => {
    mocks.getUtenzeVisureRoutingAnomalies.mockResolvedValue(makeResponse([makeItem({ id: "a-9" })]));
    const pendingResolve = deferred<UtenzeVisuraRoutingAnomaly>();
    mocks.resolveUtenzeVisureRoutingAnomaly
      .mockReturnValueOnce(pendingResolve.promise)
      .mockRejectedValueOnce(new Error("boom resolve"))
      .mockRejectedValueOnce(42);
    render(<UtenzeVisureRoutingAnomaliesPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Segna risolta" }));
    const busy = screen.getByRole("button", { name: "Risolvo..." }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(mocks.resolveUtenzeVisureRoutingAnomaly).toHaveBeenCalledWith("token-1", "a-9");
    pendingResolve.resolve(makeItem({ id: "a-9" }));
    await waitFor(() => expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Segna risolta" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Segna risolta" }));
    expect(await screen.findByText("boom resolve")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Segna risolta" }));
    expect(await screen.findByText("Errore risoluzione anomalia")).toBeTruthy();
    expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenCalledTimes(2);
  });

  test("drives search, filter and pagination parameters", async () => {
    mocks.getUtenzeVisureRoutingAnomalies.mockResolvedValue(makeResponse([makeItem()], { total: 60 }));
    render(<UtenzeVisureRoutingAnomaliesPage />);
    expect(await screen.findByText("Pagina 1 di 3")).toBeTruthy();

    const next = screen.getByRole("button", { name: "Successiva" });
    fireEvent.click(next);
    expect(await screen.findByText("Pagina 2 di 3")).toBeTruthy();
    await waitFor(() =>
      expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenLastCalledWith("token-1", {
        resolved: false,
        search: undefined,
        page: 2,
        pageSize: 25,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    expect(await screen.findByText("Pagina 1 di 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    fireEvent.click(await screen.findByRole("button", { name: "Successiva" }));
    expect(await screen.findByText("Pagina 3 di 3")).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("button", { name: "Successiva" }) as HTMLButtonElement).disabled).toBe(true));

    const input = screen.getByPlaceholderText("Cerca per file, CF/PIVA, path") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "  rossi  " } });
    expect(input.value).toBe("  rossi  ");
    const callsBeforeKey = mocks.getUtenzeVisureRoutingAnomalies.mock.calls.length;
    fireEvent.keyDown(input, { key: "a" });
    expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenCalledTimes(callsBeforeKey);
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenLastCalledWith("token-1", {
        resolved: false,
        search: "rossi",
        page: 1,
        pageSize: 25,
      }),
    );

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Solo aperte",
      "Solo risolte",
      "Tutte",
    ]);
    fireEvent.change(select, { target: { value: "resolved" } });
    await waitFor(() =>
      expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenLastCalledWith("token-1", {
        resolved: true,
        search: "rossi",
        page: 1,
        pageSize: 25,
      }),
    );
    fireEvent.change(select, { target: { value: "all" } });
    await waitFor(() =>
      expect(mocks.getUtenzeVisureRoutingAnomalies).toHaveBeenLastCalledWith("token-1", {
        resolved: undefined,
        search: "rossi",
        page: 1,
        pageSize: 25,
      }),
    );
  });
});
