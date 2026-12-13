import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { RiordinoNotification } from "@/types/riordino";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  list: vi.fn(),
  markRead: vi.fn(),
  checkDeadlines: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => ({
  listRiordinoNotifications: (...args: unknown[]) => {
    mocks.calls.push(`list:${String(args[0])}`);
    return mocks.list(...args);
  },
  markRiordinoNotificationRead: (...args: unknown[]) => {
    mocks.calls.push(`mark:${String(args[0])}:${String(args[1])}`);
    return mocks.markRead(...args);
  },
  checkRiordinoDeadlines: (...args: unknown[]) => {
    mocks.calls.push(`check:${String(args[0])}`);
    return mocks.checkDeadlines(...args);
  },
}));

import { RiordinoNotificationBell } from "@/components/riordino/notifications/notification-bell";

function notification(overrides: Partial<RiordinoNotification> = {}): RiordinoNotification {
  return {
    id: "n-1",
    user_id: 1,
    practice_id: null,
    type: "deadline_warning",
    message: "Scadenza vicina",
    is_read: false,
    created_at: "2026-01-02T10:30:00Z",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function bellButton() {
  return screen.getByRole("button", { name: "Notifiche riordino" });
}

async function renderOpen(token = "tok") {
  const view = render(<RiordinoNotificationBell token={token} />);
  await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1));
  fireEvent.click(bellButton());
  return view;
}

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.list.mockReset();
  mocks.markRead.mockReset();
  mocks.checkDeadlines.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RiordinoNotificationBell", () => {
  test("loads once on mount, closed by default, without badge when nothing is unread", async () => {
    mocks.list.mockResolvedValue([notification({ is_read: true })]);
    const { container } = render(<RiordinoNotificationBell token="tok" />);

    await waitFor(() => expect(mocks.calls).toEqual(["list:tok"]));
    const button = bellButton();
    expect(button.getAttribute("type")).toBe("button");
    expect(button.className).not.toContain(" border-[#8CB39D] text-[#1D4E35]");
    expect(button.querySelector("span")).toBeNull();
    expect(screen.queryByText("Verifica scadenze")).toBeNull();
    expect(container.querySelectorAll("button")).toHaveLength(1);
  });

  test("does not poll: advancing timers triggers no further requests", async () => {
    vi.useFakeTimers();
    mocks.list.mockResolvedValue([]);
    render(<RiordinoNotificationBell token="tok" />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(mocks.calls).toEqual(["list:tok"]);
  });

  test("reloads when the token changes", async () => {
    mocks.list.mockResolvedValue([]);
    const { rerender } = render(<RiordinoNotificationBell token="a" />);
    await waitFor(() => expect(mocks.calls).toEqual(["list:a"]));

    rerender(<RiordinoNotificationBell token="a" />);
    rerender(<RiordinoNotificationBell token="b" />);
    await waitFor(() => expect(mocks.calls).toEqual(["list:a", "list:b"]));
  });

  test("shows unread badge, toggles the panel and renders items", async () => {
    mocks.list.mockResolvedValue([
      notification({ id: "n-1", message: "Prima", type: "deadline_warning" }),
      notification({ id: "n-2", message: "Seconda", is_read: true, type: "info" }),
    ]);
    render(<RiordinoNotificationBell token="tok" />);

    await waitFor(() => expect(bellButton().querySelector("span")?.textContent).toBe("1"));
    fireEvent.click(bellButton());

    expect(bellButton().className).toContain("border-[#8CB39D] text-[#1D4E35]");
    expect(screen.getAllByText("Notifiche riordino")).toHaveLength(1);
    expect(screen.getByText("1 non lette")).toBeTruthy();
    expect(screen.getByText("Prima").closest(".rounded-xl")?.className).toContain("border-[#D4E6DA] bg-[#F5FBF7]");
    expect(screen.getByText("Seconda").closest(".rounded-xl")?.className).toContain("border-gray-100 bg-white");
    expect(screen.getByText(/^Deadline Warning • /)).toBeTruthy();
    expect(screen.getByText(/^Info • /)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Segna letta" })).toHaveLength(1);
    expect(screen.queryByText("Nessuna notifica disponibile.")).toBeNull();

    fireEvent.click(bellButton());
    expect(screen.queryByText("1 non lette")).toBeNull();
  });

  test("caps the badge at 9+", async () => {
    mocks.list.mockResolvedValue(
      Array.from({ length: 10 }, (_, index) => notification({ id: `n-${index}`, message: `M${index}` })),
    );
    render(<RiordinoNotificationBell token="tok" />);

    await waitFor(() => expect(bellButton().querySelector("span")?.textContent).toBe("9+"));
  });

  test("shows exactly 9 without capping", async () => {
    mocks.list.mockResolvedValue(
      Array.from({ length: 9 }, (_, index) => notification({ id: `n-${index}`, message: `M${index}` })),
    );
    render(<RiordinoNotificationBell token="tok" />);

    await waitFor(() => expect(bellButton().querySelector("span")?.textContent).toBe("9"));
  });

  test("shows the empty state", async () => {
    mocks.list.mockResolvedValue([]);
    await renderOpen();

    expect(screen.getByText("Nessuna notifica disponibile.")).toBeTruthy();
    expect(screen.getByText("0 non lette")).toBeTruthy();
  });

  test("shows the load error message", async () => {
    mocks.list.mockRejectedValueOnce(new Error("Errore rete"));
    await renderOpen();
    expect(await screen.findByText("Errore rete")).toBeTruthy();
  });

  test("uses the load fallback for non-Error rejections", async () => {
    mocks.list.mockRejectedValueOnce("boom");
    await renderOpen();
    expect(await screen.findByText("Impossibile caricare le notifiche")).toBeTruthy();
  });

  test("marks a notification read then refreshes, disabling actions while busy", async () => {
    mocks.list.mockResolvedValueOnce([notification({ id: "n-7" })]).mockResolvedValueOnce([
      notification({ id: "n-7", is_read: true }),
    ]);
    const pending = deferred<RiordinoNotification>();
    mocks.markRead.mockReturnValueOnce(pending.promise);
    await renderOpen();

    const markButton = await screen.findByRole("button", { name: "Segna letta" });
    fireEvent.click(markButton);
    expect((markButton as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Verifica scadenze" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pending.resolve(notification({ id: "n-7", is_read: true }));
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Segna letta" })).toBeNull());
    expect(mocks.calls).toEqual(["list:tok", "mark:tok:n-7", "list:tok"]);
    expect((screen.getByRole("button", { name: "Verifica scadenze" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("0 non lette")).toBeTruthy();
  });

  test("reports mark-read failures with message or fallback and skips the refresh", async () => {
    mocks.list.mockResolvedValue([notification({ id: "n-7" })]);
    mocks.markRead.mockRejectedValueOnce(new Error("Non autorizzato")).mockRejectedValueOnce(42);
    await renderOpen();

    fireEvent.click(await screen.findByRole("button", { name: "Segna letta" }));
    expect(await screen.findByText("Non autorizzato")).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Segna letta" }) as HTMLButtonElement).disabled).toBe(false),
    );

    fireEvent.click(screen.getByRole("button", { name: "Segna letta" }));
    expect(await screen.findByText("Impossibile aggiornare la notifica")).toBeTruthy();
    expect(mocks.calls).toEqual(["list:tok", "mark:tok:n-7", "mark:tok:n-7"]);
  });

  test("checks deadlines then refreshes and clears a previous error", async () => {
    mocks.list.mockRejectedValueOnce(new Error("Errore iniziale")).mockResolvedValueOnce([notification()]);
    mocks.checkDeadlines.mockResolvedValueOnce([]);
    await renderOpen();
    expect(await screen.findByText("Errore iniziale")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Verifica scadenze" }));
    await waitFor(() => expect(screen.queryByText("Errore iniziale")).toBeNull());
    expect(screen.getByText("Scadenza vicina")).toBeTruthy();
    expect(mocks.calls).toEqual(["list:tok", "check:tok", "list:tok"]);
  });

  test("reports deadline-check failures with message or fallback", async () => {
    mocks.list.mockResolvedValue([]);
    mocks.checkDeadlines.mockRejectedValueOnce(new Error("Timeout")).mockRejectedValueOnce(null);
    await renderOpen();

    fireEvent.click(screen.getByRole("button", { name: "Verifica scadenze" }));
    expect(await screen.findByText("Timeout")).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Verifica scadenze" }) as HTMLButtonElement).disabled).toBe(false),
    );

    fireEvent.click(screen.getByRole("button", { name: "Verifica scadenze" }));
    expect(await screen.findByText("Impossibile verificare le scadenze")).toBeTruthy();
    expect(mocks.calls).toEqual(["list:tok", "check:tok", "check:tok"]);
  });

  test("a failing refresh after an action shows the load fallback", async () => {
    mocks.list.mockResolvedValueOnce([]).mockRejectedValueOnce({});
    mocks.checkDeadlines.mockResolvedValueOnce([]);
    await renderOpen();

    fireEvent.click(screen.getByRole("button", { name: "Verifica scadenze" }));
    expect(await screen.findByText("Impossibile caricare le notifiche")).toBeTruthy();
    expect(mocks.calls).toEqual(["list:tok", "check:tok", "list:tok"]);
  });
});
