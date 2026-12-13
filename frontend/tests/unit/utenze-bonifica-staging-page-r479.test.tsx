import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeBonificaStagingPage from "@/app/utenze/bonifica-staging/page";
import type { BonificaUserStaging, BonificaUserStagingListResponse } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getUtenzeBonificaStaging: vi.fn(),
  bulkApproveUtenzeBonificaStaging: vi.fn(),
  calls: [] as string[],
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getUtenzeBonificaStaging: mocks.getUtenzeBonificaStaging,
  bulkApproveUtenzeBonificaStaging: mocks.bulkApproveUtenzeBonificaStaging,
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
    children: (context: { token: string }) => ReactNode;
  }) => (
    <main data-testid="module-page" data-title={title} data-description={description} data-breadcrumb={breadcrumb}>
      {children({ token: "token-1" })}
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

function makeItem(overrides: Partial<BonificaUserStaging> = {}): BonificaUserStaging {
  return {
    id: "stg-1",
    wc_id: 42,
    username: "mrossi",
    email: "m@example.test",
    user_type: "private",
    business_name: "Rossi Srl",
    first_name: "Mario",
    last_name: "Rossi",
    tax: "RSSMRA80A01H501U",
    phone: null,
    mobile: null,
    role: null,
    enabled: true,
    wc_synced_at: "not-a-date-synced",
    review_status: "pending",
    matched_subject_id: "subj-1",
    matched_subject_display_name: "Rossi Mario",
    mismatch_fields: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function listResponse(items: BonificaUserStaging[], total = items.length): BonificaUserStagingListResponse {
  return { items, total, page: 1, page_size: 25 } as BonificaUserStagingListResponse;
}

const button = (name: RegExp | string) => screen.getByRole("button", { name });

async function renderLoaded(response: BonificaUserStagingListResponse) {
  mocks.getUtenzeBonificaStaging.mockResolvedValueOnce(response);
  render(<UtenzeBonificaStagingPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento staging...")).toBeNull());
}

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.getUtenzeBonificaStaging.mockReset();
  mocks.bulkApproveUtenzeBonificaStaging.mockReset();
  mocks.getUtenzeBonificaStaging.mockImplementation(async (_token: string, params: { page: number }) => {
    mocks.calls.push(`get:${params.page}`);
    return listResponse([]);
  });
});

afterEach(() => {
  cleanup();
});

describe("UtenzeBonificaStagingPage (R479 characterization)", () => {
  test("renders module chrome and loading state with disabled actions", async () => {
    const pending = deferred<BonificaUserStagingListResponse>();
    mocks.getUtenzeBonificaStaging.mockReturnValueOnce(pending.promise);
    render(<UtenzeBonificaStagingPage />);

    const chrome = screen.getByTestId("module-page");
    expect(chrome.dataset.title).toBe("Staging consorziati");
    expect(chrome.dataset.description).toBe(
      "Elenco consorziati importati da WhiteCompany in staging, con import esplicito verso Utenze.",
    );
    expect(chrome.dataset.breadcrumb).toBe("Utenze / Staging consorziati");

    const loading = screen.getByText("Caricamento staging...");
    expect(loading.className).toBe("rounded-2xl border border-gray-100 bg-white p-5 text-sm text-gray-500");
    expect(screen.getByText("0 record")).toBeTruthy();
    expect((button("Aggiorna") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Importa in anagrafica (0)") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Indietro") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Avanti") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Pagina 1 / 1")).toBeTruthy();
    expect(mocks.getUtenzeBonificaStaging).toHaveBeenCalledWith("token-1", { page: 1, page_size: 25 });

    await act(async () => {
      pending.resolve(listResponse([]));
    });
    expect(screen.queryByText("Caricamento staging...")).toBeNull();
  });

  test("renders empty state when there are no items", async () => {
    await renderLoaded(listResponse([]));
    expect(screen.getByText("Nessun consorziato in staging").tagName).toBe("H3");
    expect(screen.getByText("Avvia una sync WhiteCompany (consorziati) per popolare lo staging.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect((button("Aggiorna") as HTMLButtonElement).disabled).toBe(false);
    expect((button("Indietro") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Avanti") as HTMLButtonElement).disabled).toBe(true);
  });

  test("renders rows with display name fallbacks, dashes and match links", async () => {
    const items = [
      makeItem(),
      makeItem({ id: "stg-2", wc_id: 2, last_name: null, first_name: "Solo", tax: null, email: null }),
      makeItem({
        id: "stg-3",
        wc_id: 3,
        last_name: null,
        first_name: null,
        matched_subject_id: null,
        matched_subject_display_name: null,
        wc_synced_at: null,
        review_status: "approved",
      }),
      makeItem({ id: "stg-4", wc_id: 4, last_name: "", first_name: "", business_name: null }),
      makeItem({ id: "stg-5", wc_id: 5, last_name: null, first_name: null, business_name: null, username: null }),
      makeItem({
        id: "stg-6",
        wc_id: 6,
        last_name: null,
        first_name: null,
        business_name: null,
        username: null,
        email: null,
      }),
    ];
    await renderLoaded(listResponse(items, 6));

    expect(screen.getByText("6 record")).toBeTruthy();
    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(["", "Nome", "CF/PIVA", "Email", "Stato", "Match", "Sync"]);
    expect(screen.getByRole("table").className).toBe("data-table");

    const rows = screen.getAllByRole("row").slice(1);
    const cells = rows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent));
    expect(cells).toEqual([
      ["", "Rossi Mariowc_id: 42", "RSSMRA80A01H501U", "m@example.test", "pending", "Rossi Mario", "not-a-date-synced"],
      ["", "Solowc_id: 2", "—", "—", "pending", "Rossi Mario", "not-a-date-synced"],
      ["", "Rossi Srlwc_id: 3", "RSSMRA80A01H501U", "m@example.test", "approved", "—", "—"],
      ["", "mrossiwc_id: 4", "RSSMRA80A01H501U", "m@example.test", "pending", "Rossi Mario", "not-a-date-synced"],
      ["", "m@example.testwc_id: 5", "RSSMRA80A01H501U", "m@example.test", "pending", "Rossi Mario", "not-a-date-synced"],
      ["", "6wc_id: 6", "RSSMRA80A01H501U", "—", "pending", "Rossi Mario", "not-a-date-synced"],
    ]);

    const matchLinks = within(rows[0]).getAllByRole("link");
    expect(matchLinks.map((link) => link.textContent)).toEqual(["Rossi Mario", "Rossi Mario"]);
    expect(matchLinks[0].getAttribute("href")).toBe("/utenze/bonifica-staging/stg-1");
    expect(matchLinks[0].className).toBe("font-medium text-[#1D4E35] hover:text-[#143726]");
    expect(matchLinks[1].getAttribute("href")).toBe("/utenze/subj-1");
    expect(matchLinks[1].className).toBe("text-[#1D4E35] hover:text-[#143726]");
    expect(within(rows[2]).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("wc_id: 42").className).toBe("mt-1 text-xs text-gray-400");

    const formatted = "2026-01-02T10:00:00Z";
    cleanup();
    await renderLoaded(listResponse([makeItem({ wc_synced_at: formatted })]));
    const expected = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short" }).format(
      new Date(formatted),
    );
    expect(screen.getByText(expected)).toBeTruthy();
  });

  test("toggles single rows and the select-all checkbox", async () => {
    await renderLoaded(listResponse([makeItem(), makeItem({ id: "stg-2", wc_id: 2 })]));
    const [all, first, second] = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(all.className).toBe("h-4 w-4 accent-[#1D4E35]");
    expect(first.className).toBe("h-4 w-4 accent-[#1D4E35]");
    expect([all.checked, first.checked, second.checked]).toEqual([false, false, false]);

    fireEvent.click(first);
    expect([all.checked, first.checked, second.checked]).toEqual([false, true, false]);
    expect((button("Importa in anagrafica (1)") as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(second);
    expect([all.checked, first.checked, second.checked]).toEqual([true, true, true]);
    expect(button("Importa in anagrafica (2)")).toBeTruthy();

    fireEvent.click(first);
    expect([all.checked, first.checked, second.checked]).toEqual([false, false, true]);

    fireEvent.click(all);
    expect([all.checked, first.checked, second.checked]).toEqual([true, true, true]);

    fireEvent.click(all);
    expect([all.checked, first.checked, second.checked]).toEqual([false, false, false]);
    expect((button("Importa in anagrafica (0)") as HTMLButtonElement).disabled).toBe(true);
  });

  test("bulk approves selected ids then reloads and clears selection", async () => {
    await renderLoaded(listResponse([makeItem(), makeItem({ id: "stg-2", wc_id: 2 })]));
    const pending = deferred<unknown>();
    mocks.bulkApproveUtenzeBonificaStaging.mockImplementation((_token: string, ids: string[]) => {
      mocks.calls.push(`bulk:${ids.join(",")}`);
      return pending.promise;
    });
    mocks.getUtenzeBonificaStaging.mockImplementation(async (_token: string, params: { page: number }) => {
      mocks.calls.push(`get:${params.page}`);
      return listResponse([makeItem({ review_status: "approved" })]);
    });

    const [, first, second] = screen.getAllByRole("checkbox");
    fireEvent.click(second);
    fireEvent.click(first);
    fireEvent.click(button("Importa in anagrafica (2)"));

    const busy = button("Import in corso...") as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(mocks.bulkApproveUtenzeBonificaStaging).toHaveBeenCalledWith("token-1", ["stg-2", "stg-1"]);

    await act(async () => {
      pending.resolve({});
    });
    await waitFor(() => expect(screen.getByText("approved")).toBeTruthy());
    expect(mocks.calls).toEqual(["bulk:stg-2,stg-1", "get:1"]);
    expect((button("Importa in anagrafica (0)") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/Errore/)).toBeNull();
  });

  test("shows bulk approve errors from Error and non-Error rejections", async () => {
    await renderLoaded(listResponse([makeItem()]));
    mocks.bulkApproveUtenzeBonificaStaging.mockRejectedValueOnce(new Error("Bulk KO"));
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(button("Importa in anagrafica (1)"));
    const message = await screen.findByText("Bulk KO");
    expect(message.className).toBe("mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800");
    expect(button("Importa in anagrafica (1)")).toBeTruthy();
    expect(mocks.getUtenzeBonificaStaging).toHaveBeenCalledTimes(1);

    mocks.bulkApproveUtenzeBonificaStaging.mockRejectedValueOnce("boom");
    fireEvent.click(button("Importa in anagrafica (1)"));
    expect(await screen.findByText("Errore approvazione multipla")).toBeTruthy();
  });

  test("shows load errors from Error and non-Error rejections and clears them on success", async () => {
    mocks.getUtenzeBonificaStaging.mockRejectedValueOnce(new Error("Load KO"));
    render(<UtenzeBonificaStagingPage />);
    expect(await screen.findByText("Load KO")).toBeTruthy();
    expect(screen.getByText("Nessun consorziato in staging")).toBeTruthy();

    mocks.getUtenzeBonificaStaging.mockRejectedValueOnce({ detail: "x" });
    fireEvent.click(button("Aggiorna"));
    expect(await screen.findByText("Errore caricamento staging consorziati")).toBeTruthy();

    mocks.getUtenzeBonificaStaging.mockResolvedValueOnce(listResponse([makeItem()]));
    fireEvent.click(button("Aggiorna"));
    await waitFor(() => expect(screen.queryByText("Errore caricamento staging consorziati")).toBeNull());
    expect(screen.getByText("1 record")).toBeTruthy();
  });

  test("keeps previous items and selection when a reload fails", async () => {
    await renderLoaded(listResponse([makeItem()]));
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    mocks.getUtenzeBonificaStaging.mockRejectedValueOnce(new Error("Reload KO"));
    fireEvent.click(button("Aggiorna"));
    expect(await screen.findByText("Reload KO")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(button("Importa in anagrafica (1)")).toBeTruthy();
  });

  test("paginates forward and back with page bounds", async () => {
    mocks.getUtenzeBonificaStaging.mockImplementation(async (_token: string, params: { page: number }) => {
      mocks.calls.push(`get:${params.page}`);
      return listResponse([makeItem({ id: `stg-p${params.page}` })], 51);
    });
    render(<UtenzeBonificaStagingPage />);
    await screen.findByText("Pagina 1 / 3");
    await waitFor(() => expect((button("Avanti") as HTMLButtonElement).disabled).toBe(false));
    expect((button("Indietro") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("51 record")).toBeTruthy();

    fireEvent.click(button("Avanti"));
    await screen.findByText("Pagina 2 / 3");
    await waitFor(() => expect((button("Indietro") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button("Avanti"));
    await screen.findByText("Pagina 3 / 3");
    await waitFor(() => expect(screen.queryByText("Caricamento staging...")).toBeNull());
    expect((button("Avanti") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(button("Indietro"));
    await screen.findByText("Pagina 2 / 3");
    await waitFor(() => expect(screen.queryByText("Caricamento staging...")).toBeNull());
    expect(mocks.calls).toEqual(["get:1", "get:2", "get:3", "get:2"]);
    expect(mocks.getUtenzeBonificaStaging).toHaveBeenLastCalledWith("token-1", { page: 2, page_size: 25 });
    expect(screen.getAllByRole("link")[0].getAttribute("href")).toBe("/utenze/bonifica-staging/stg-p2");
  });

  test("disables bulk approve when nothing is selected so the handler is never invoked", async () => {
    await renderLoaded(listResponse([makeItem()]));
    const action = button("Importa in anagrafica (0)") as HTMLButtonElement;
    expect(action.disabled).toBe(true);
    fireEvent.click(action);
    expect(mocks.bulkApproveUtenzeBonificaStaging).not.toHaveBeenCalled();
    expect(screen.queryByText("Import in corso...")).toBeNull();
  });
});
