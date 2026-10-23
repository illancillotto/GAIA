import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { PresenzeDailyRecord } from "@/types/api";

const mocks = vi.hoisted(() => ({
  token: vi.fn<() => string | null>(),
  update: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mocks.token(),
}));

vi.mock("@/lib/api", () => ({
  updatePresenzeDailyRecord: (...args: unknown[]) => mocks.update(...args),
}));

import { MealVoucherControl } from "@/components/presenze/meal-voucher-control";

function record(overrides: Partial<PresenzeDailyRecord> = {}): PresenzeDailyRecord {
  return { id: "rec-1", ...overrides } as PresenzeDailyRecord;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("MealVoucherControl", () => {
  beforeEach(() => {
    mocks.token.mockReturnValue("tok");
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test("renders defaults when voucher fields are missing", () => {
    const { container } = render(<MealVoucherControl record={record()} disabled={false} onSaved={vi.fn()} />);

    expect(container.firstElementChild?.className).toBe("rounded border p-2 text-sm");
    expect(screen.getByText("Buono pasto: 0 · non riconosciuto")).toBeTruthy();
    const checkbox = screen.getByRole("checkbox", { name: "Buono pasto manuale" }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(checkbox.disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Il buono automatico rimane riconosciuto/)).toBeNull();
  });

  test("renders count, joined sources, manual flag and automatic note", () => {
    render(
      <MealVoucherControl
        record={record({
          meal_voucher_count: 1,
          meal_voucher_sources: ["automatic", "manual"],
          meal_voucher_manual: true,
          meal_voucher_automatic: true,
        })}
        disabled={false}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByText("Buono pasto: 1 · automatic + manual")).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    const note = screen.getByText("Il buono automatico rimane riconosciuto anche rimuovendo quello manuale.");
    expect(note.className).toBe("text-xs");
  });

  test("empty sources fall back to non riconosciuto", () => {
    render(<MealVoucherControl record={record({ meal_voucher_sources: [] })} disabled={false} onSaved={vi.fn()} />);

    expect(screen.getByText("Buono pasto: 0 · non riconosciuto")).toBeTruthy();
  });

  test("disabled prop disables the checkbox and blocks saving", () => {
    render(<MealVoucherControl record={record()} disabled onSaved={vi.fn()} />);

    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.disabled).toBe(true);
    fireEvent.click(checkbox);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  test("missing token skips the API call", () => {
    mocks.token.mockReturnValue(null);
    render(<MealVoucherControl record={record()} disabled={false} onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole("checkbox"));

    expect(mocks.token).toHaveBeenCalledTimes(1);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("saves the toggled value, shows saving status and forwards the result", async () => {
    const pending = deferred<PresenzeDailyRecord>();
    mocks.update.mockReturnValue(pending.promise);
    const onSaved = vi.fn();
    render(<MealVoucherControl record={record()} disabled={false} onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("checkbox"));

    expect(mocks.update).toHaveBeenCalledWith("tok", "rec-1", { meal_voucher_manual: true });
    expect(screen.getByRole("status").textContent).toBe("Salvataggio…");
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);

    const saved = record({ id: "rec-1", meal_voucher_manual: true });
    await act(async () => {
      pending.resolve(saved);
    });

    expect(onSaved).toHaveBeenCalledWith(saved);
    expect(screen.queryByRole("status")).toBeNull();
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(false);
  });

  test("sends false when unchecking a manual voucher", async () => {
    mocks.update.mockResolvedValue(record({ meal_voucher_manual: false }));
    render(<MealVoucherControl record={record({ meal_voucher_manual: true })} disabled={false} onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole("checkbox"));

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(mocks.update).toHaveBeenCalledWith("tok", "rec-1", { meal_voucher_manual: false });
  });

  test("ignores a second toggle while a save is in flight", async () => {
    const pending = deferred<PresenzeDailyRecord>();
    mocks.update.mockReturnValue(pending.promise);
    render(<MealVoucherControl record={record()} disabled={false} onSaved={vi.fn()} />);
    const checkbox = screen.getByRole("checkbox");

    act(() => {
      fireEvent.click(checkbox);
      fireEvent.click(checkbox);
    });

    expect(mocks.update).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(record());
    });
  });

  test("shows the Error message and clears it on the next attempt", async () => {
    mocks.update.mockRejectedValueOnce(new Error("Server KO"));
    const onSaved = vi.fn();
    render(<MealVoucherControl record={record()} disabled={false} onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("checkbox"));

    expect((await screen.findByRole("alert")).textContent).toBe("Server KO");
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();

    const pending = deferred<PresenzeDailyRecord>();
    mocks.update.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => {
      pending.resolve(record());
    });
  });

  test("uses the fallback message for non-Error rejections", async () => {
    mocks.update.mockRejectedValueOnce("boom");
    render(<MealVoucherControl record={record()} disabled={false} onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole("checkbox"));

    expect((await screen.findByRole("alert")).textContent).toBe("Buono pasto non salvato");
  });
});
