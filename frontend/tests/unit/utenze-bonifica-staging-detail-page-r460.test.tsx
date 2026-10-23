import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeBonificaStagingDetailPage from "@/app/utenze/bonifica-staging/[stagingId]/page";
import type { BonificaUserStaging } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getUtenzeBonificaStagingItem: vi.fn(),
  approveUtenzeBonificaStagingItem: vi.fn(),
  rejectUtenzeBonificaStagingItem: vi.fn(),
  push: vi.fn(),
  params: { value: { stagingId: "stg-1" } as { stagingId: string } | null },
  calls: [] as string[],
}));

vi.mock("next/navigation", () => ({
  useParams: () => mocks.params.value,
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getUtenzeBonificaStagingItem: mocks.getUtenzeBonificaStagingItem,
  approveUtenzeBonificaStagingItem: mocks.approveUtenzeBonificaStagingItem,
  rejectUtenzeBonificaStagingItem: mocks.rejectUtenzeBonificaStagingItem,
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
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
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
    phone: "070000",
    mobile: "333000",
    role: "consorziato",
    enabled: true,
    wc_synced_at: "not-a-date-synced",
    review_status: "pending",
    matched_subject_id: "subj-1",
    matched_subject_display_name: "Rossi Mario",
    mismatch_fields: { email: ["a", "b"] },
    reviewed_by: null,
    reviewed_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function rowValue(label: string): string | null {
  const labelNode = screen.getByText(label, { selector: "span" });
  const row = labelNode.parentElement as HTMLElement;
  expect(row.className).toBe("flex flex-wrap items-baseline justify-between gap-3");
  expect(labelNode.className).toBe("text-gray-500");
  const valueNode = row.children[1] as HTMLElement;
  expect(valueNode.className).toBe("font-medium text-gray-900");
  return valueNode.textContent;
}

function button(name: RegExp): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

beforeEach(() => {
  mocks.params.value = { stagingId: "stg-1" };
  mocks.calls.length = 0;
  mocks.push.mockReset();
  mocks.getUtenzeBonificaStagingItem.mockReset().mockImplementation(async (...args: unknown[]) => {
    mocks.calls.push(`get:${args.join(",")}`);
    return makeItem();
  });
  mocks.approveUtenzeBonificaStagingItem.mockReset().mockImplementation(async (...args: unknown[]) => {
    mocks.calls.push(`approve:${args.join(",")}`);
    return makeItem();
  });
  mocks.rejectUtenzeBonificaStagingItem.mockReset().mockImplementation(async (...args: unknown[]) => {
    mocks.calls.push(`reject:${args.join(",")}`);
    return makeItem();
  });
});

afterEach(() => {
  cleanup();
});

describe("UtenzeBonificaStagingDetailPage", () => {
  test("renders module chrome and the full record with populated fields", async () => {
    render(<UtenzeBonificaStagingDetailPage />);
    const page = screen.getByTestId("module-page");
    expect(page.getAttribute("data-title")).toBe("Dettaglio staging consorziato");
    expect(page.getAttribute("data-description")).toBe(
      "Revisione record importato da WhiteCompany prima dell'import verso Utenze.",
    );
    expect(page.getAttribute("data-breadcrumb")).toBe("Utenze / Staging consorziati");

    expect(screen.getByText("Caricamento dettaglio...")).toBeTruthy();
    expect(button(/Aggiorna$/).disabled).toBe(true);
    expect(button(/Rifiuta/).disabled).toBe(true);

    await screen.findByText("Anagrafica");
    expect(mocks.calls).toEqual(["get:token-1,stg-1"]);
    expect(rowValue("Nome")).toBe("Rossi Mario");
    expect(rowValue("CF/PIVA")).toBe("RSSMRA80A01H501U");
    expect(rowValue("Email")).toBe("m@example.test");
    expect(rowValue("Telefono")).toBe("070000");
    expect(rowValue("Mobile")).toBe("333000");
    expect(rowValue("Ruolo")).toBe("consorziato");
    expect(rowValue("Enabled")).toBe("Si");
    expect(rowValue("review_status")).toBe("pending");
    expect(rowValue("wc_id")).toBe("42");
    expect(rowValue("Synced at")).toBe("not-a-date-synced");
    expect(rowValue("Reviewed at")).toBe("—");
    expect(rowValue("Matched subject")).toBe("Rossi Mario");
    expect(screen.getByText("Mismatch fields").nextElementSibling?.textContent).toBe(
      JSON.stringify({ email: ["a", "b"] }, null, 2),
    );
    expect(button(/Aggiorna da WhiteCompany/).disabled).toBe(false);
    expect(button(/Rifiuta/).disabled).toBe(false);
    expect(screen.getAllByRole("button").map((node) => node.textContent)).toEqual([
      "← Torna alla lista",
      "Aggiorna",
      "Rifiuta",
      "Aggiorna da WhiteCompany",
    ]);
  });

  test("renders fallbacks for missing values", async () => {
    mocks.getUtenzeBonificaStagingItem.mockResolvedValue(
      makeItem({
        first_name: null,
        last_name: null,
        business_name: null,
        tax: null,
        email: null,
        phone: null,
        mobile: null,
        role: null,
        enabled: false,
        wc_synced_at: null,
        matched_subject_id: null,
        matched_subject_display_name: null,
        mismatch_fields: null,
      }),
    );
    render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Anagrafica");
    for (const label of ["Nome", "CF/PIVA", "Email", "Telefono", "Mobile", "Ruolo", "Synced at", "Matched subject"]) {
      expect(rowValue(label)).toBe("—");
    }
    expect(rowValue("Enabled")).toBe("No");
    expect(screen.getByText("Mismatch fields").nextElementSibling?.textContent).toBe("—");
    expect(button(/Importa in anagrafica/)).toBeTruthy();
  });

  test("falls back to the business name and handles undefined optional values", async () => {
    mocks.getUtenzeBonificaStagingItem.mockResolvedValue(
      makeItem({ first_name: null, last_name: "", tax: undefined as unknown as null }),
    );
    render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Anagrafica");
    expect(rowValue("Nome")).toBe("Rossi Srl");
    expect(rowValue("CF/PIVA")).toBe("—");
  });

  test("shows the error message from Error instances and the missing record notice", async () => {
    mocks.getUtenzeBonificaStagingItem.mockRejectedValue(new Error("boom"));
    render(<UtenzeBonificaStagingDetailPage />);
    const alert = await screen.findByText("boom");
    expect(alert.className).toBe("mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800");
    expect(screen.getByText("Record non disponibile.")).toBeTruthy();
    expect(button(/Importa in anagrafica/).disabled).toBe(false);
  });

  test("uses the fallback message for non-Error failures and clears the error after a reload", async () => {
    mocks.getUtenzeBonificaStagingItem.mockRejectedValueOnce("nope");
    render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Errore caricamento dettaglio staging");
    fireEvent.click(button(/Aggiorna$/));
    await screen.findByText("Anagrafica");
    expect(screen.queryByText("Errore caricamento dettaglio staging")).toBeNull();
    expect(mocks.calls).toEqual(["get:token-1,stg-1"]);
    expect(mocks.getUtenzeBonificaStagingItem).toHaveBeenCalledTimes(2);
  });

  test("does not load without a staging id and keeps actions disabled", async () => {
    mocks.params.value = null;
    render(<UtenzeBonificaStagingDetailPage />);
    await act(async () => {});
    expect(mocks.getUtenzeBonificaStagingItem).not.toHaveBeenCalled();
    expect(screen.getByText("Caricamento dettaglio...")).toBeTruthy();
    expect(button(/Rifiuta/).disabled).toBe(true);
    expect(button(/Importa in anagrafica/).disabled).toBe(true);
  });

  test("approve calls the API then reloads, disabling actions while busy", async () => {
    render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Anagrafica");
    const pending = deferred<BonificaUserStaging>();
    mocks.approveUtenzeBonificaStagingItem.mockImplementationOnce(async (...args: unknown[]) => {
      mocks.calls.push(`approve:${args.join(",")}`);
      return pending.promise;
    });
    fireEvent.click(button(/Aggiorna da WhiteCompany/));
    await waitFor(() => expect(button(/Rifiuta/).disabled).toBe(true));
    expect(button(/Aggiorna da WhiteCompany/).disabled).toBe(true);
    expect(button(/Aggiorna$/).disabled).toBe(false);
    await act(async () => pending.resolve(makeItem()));
    await waitFor(() => expect(button(/Rifiuta/).disabled).toBe(false));
    expect(mocks.calls).toEqual(["get:token-1,stg-1", "approve:token-1,stg-1", "get:token-1,stg-1"]);
    expect(mocks.rejectUtenzeBonificaStagingItem).not.toHaveBeenCalled();
  });

  test("reject calls the API then reloads, disabling actions while busy", async () => {
    render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Anagrafica");
    const pending = deferred<BonificaUserStaging>();
    mocks.rejectUtenzeBonificaStagingItem.mockImplementationOnce(async (...args: unknown[]) => {
      mocks.calls.push(`reject:${args.join(",")}`);
      return pending.promise;
    });
    fireEvent.click(button(/Rifiuta/));
    await waitFor(() => expect(button(/Rifiuta/).disabled).toBe(true));
    await act(async () => pending.resolve(makeItem()));
    await waitFor(() => expect(button(/Rifiuta/).disabled).toBe(false));
    expect(mocks.calls).toEqual(["get:token-1,stg-1", "reject:token-1,stg-1", "get:token-1,stg-1"]);
    expect(mocks.approveUtenzeBonificaStagingItem).not.toHaveBeenCalled();
  });

  test("actions are no-ops once the staging id disappears", async () => {
    const view = render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Anagrafica");
    mocks.params.value = { stagingId: "" };
    view.rerender(<UtenzeBonificaStagingDetailPage />);
    fireEvent.click(button(/Rifiuta/));
    fireEvent.click(button(/Aggiorna da WhiteCompany/));
    await act(async () => {});
    expect(button(/Rifiuta/).disabled).toBe(false);
    expect(mocks.calls).toEqual(["get:token-1,stg-1"]);
  });

  test("navigates back to the list", async () => {
    render(<UtenzeBonificaStagingDetailPage />);
    await screen.findByText("Anagrafica");
    fireEvent.click(button(/Torna alla lista/));
    expect(mocks.push).toHaveBeenCalledWith("/utenze/bonifica-staging");
  });
});
