import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountTest } from "@/components/communications/account-test";
import { communications } from "@/lib/communications-api";

vi.mock("@/lib/communications-api", () => ({ communications: vi.fn() }));
const props = { account: { id: "pec", name: "Ufficio PEC" }, token: "admin", busy: false };
const previous = { id: "old", state: "failed", created_at: "2026-12-01T08:10:00Z" };
const current = { id: "new", state: "pending", created_at: "2026-12-01T08:28:40Z" };
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("tracks the requested job through stale snapshots, processing and success", async () => {
  const view = render(<AccountTest {...props} latest={previous} />);
  expect(screen.getByRole("status")).toHaveTextContent("Test fallito");
  vi.mocked(communications).mockResolvedValue(current);
  const button = screen.getByRole("button");
  fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Richiesta in corso");
  await screen.findByText("Test in coda");
  expect(screen.getByRole("status")).toHaveTextContent("09:28:40");
  expect(communications).toHaveBeenCalledWith("admin", "/accounts/pec/test", {});
  view.rerender(<AccountTest {...props} latest={{ ...current, state: "processing" }} />);
  expect(screen.getByRole("status")).toHaveTextContent("in corso");
  expect(button).toBeDisabled();
  view.rerender(<AccountTest {...props} latest={{ ...current, state: "done" }} />);
  expect(screen.getByRole("status")).toHaveTextContent("Test riuscito");
  expect(button).toBeEnabled();
  view.rerender(<AccountTest {...props} latest={{ ...current, id: "another", state: "cancelled", created_at: "2026-12-01T08:30:00Z" }} />);
  expect(screen.getByRole("status")).toHaveTextContent("Test annullato");
  expect(communications).toHaveBeenCalledTimes(1);
});

it("retains a failed result after reload and reports unconfirmed requests separately", async () => {
  const view = render(<AccountTest {...props} latest={previous} />);
  for (const failure of [new Error("Accesso scaduto"), "offline"]) {
    vi.mocked(communications).mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(failure instanceof Error ? failure.message : "Richiesta del test non confermata"));
    expect(screen.getByRole("status")).toHaveTextContent("Test fallito");
  }
  view.rerender(<AccountTest {...props} busy latest={{ ...current, state: "unknown" }} />);
  expect(screen.getByRole("button")).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Esito non disponibile");
});
