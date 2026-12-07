import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { DayFocusButtons } from "@/app/presenze/giornaliere/day-focus-buttons";

test("keeps keyboard focus on requests when the anomaly button disappears", () => {
  const iso = "2026-05-18";
  const props = { iso, focus: { iso, kind: "requests" as const }, setFocus: vi.fn() };
  const { rerender } = render(<DayFocusButtons {...props} summary={{ anomalies: 1, requests: 2 }} />);
  const requestButton = screen.getByRole("button", { name: "2 ric." });
  requestButton.focus();

  rerender(<DayFocusButtons {...props} summary={{ anomalies: 0, requests: 1 }} />);

  expect(screen.getByRole("button", { name: "1 ric." })).toBe(requestButton);
  expect(requestButton).toHaveFocus();
  expect(requestButton).toHaveAttribute("title", "2026-05-18 · 1 richieste");
  expect(requestButton).toHaveClass("bg-sky-700");
});
