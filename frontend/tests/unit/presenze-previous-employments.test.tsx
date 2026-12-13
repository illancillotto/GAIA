import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { PreviousEmploymentsPanel } from "@/app/presenze/collaboratori/previous-employments-panel";

const auth = vi.hoisted(() => ({ getStoredAccessToken: vi.fn<() => string | null>(() => "token") }));
const core = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/auth", () => auth);
vi.mock("@/lib/api/core", () => core);

const person = (id: string, code: string, company: string | null = "53") => ({
  id, name: "ROSSI ADA", employee_code: code, company_code: company, birth_date: null,
});
const single = { successor: person("new", "10128", "999"), successor_first_punch: "2026-11-10", candidates: [person("old", "1420")] };
const namesakes = {
  successor: { ...person("new2", "10200"), name: "VERDI UGO" }, successor_first_punch: null,
  candidates: [person("a", "1", null), person("b", "2")],
};
const linked = vi.fn(async () => {});

beforeEach(() => {
  core.request.mockReset();
  auth.getStoredAccessToken.mockReturnValue("token");
  linked.mockClear();
});
afterEach(() => vi.restoreAllMocks());

function fill(name: string, ended = "2026-10-31") {
  const form = screen.getByRole("form", { name: `Collega ${name}` });
  fireEvent.change(form.querySelector("[name=ended]")!, { target: { value: ended } });
  return form;
}

test("confirms one person and leaves the namesakes to be chosen", async () => {
  core.request.mockResolvedValueOnce([single, namesakes]).mockResolvedValueOnce({ squadre: 1 });
  render(<PreviousEmploymentsPanel onLinked={linked} />);
  await screen.findByText("Nuove matricole da collegare");
  const choice = screen.getByRole("form", { name: "Collega VERDI UGO" }).querySelector("select")!;
  expect(choice.value).toBe("");
  expect(choice.textContent).toContain("azienda non indicata");

  fireEvent.submit(fill("ROSSI ADA"));
  await waitFor(() => expect(linked).toHaveBeenCalledOnce());
  expect(core.request).toHaveBeenLastCalledWith("/presenze/previous-employments", expect.objectContaining({
    method: "POST", headers: { Authorization: "Bearer token" },
  }));
  expect(JSON.parse(core.request.mock.lastCall![1].body)).toEqual({
    previous_id: "old", successor_id: "new", ended_on: "2026-10-31", successor_started_on: "2026-11-10",
    reason: "Stessa persona, confermato dalla pagina Collaboratori",
  });
  expect(screen.queryByRole("form", { name: "Collega ROSSI ADA" })).toBeNull();
  expect(screen.getByRole("form", { name: "Collega VERDI UGO" })).toBeInTheDocument();
});

test("keeps the proposal and explains a refused link", async () => {
  core.request.mockResolvedValueOnce([single]).mockRejectedValueOnce(new Error("Matricola non trovata")).mockRejectedValueOnce("x");
  render(<PreviousEmploymentsPanel onLinked={linked} />);
  await screen.findByText("Nuove matricole da collegare");
  fireEvent.submit(fill("ROSSI ADA"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Matricola non trovata");
  auth.getStoredAccessToken.mockReturnValue(null);
  fireEvent.submit(fill("ROSSI ADA"));
  expect(await screen.findByText("Collegamento non riuscito.")).toBeInTheDocument();
  expect(linked).not.toHaveBeenCalled();
});

test("stays hidden without proposals or session, and reports an unavailable list", async () => {
  core.request.mockResolvedValueOnce([]);
  const empty = render(<PreviousEmploymentsPanel onLinked={linked} />);
  await waitFor(() => expect(core.request).toHaveBeenCalledOnce());
  expect(empty.container).toBeEmptyDOMElement();
  empty.unmount();

  auth.getStoredAccessToken.mockReturnValue(null);
  const signedOut = render(<PreviousEmploymentsPanel onLinked={linked} />);
  expect(signedOut.container).toBeEmptyDOMElement();
  expect(core.request).toHaveBeenCalledOnce();
  signedOut.unmount();

  auth.getStoredAccessToken.mockReturnValue("token");
  core.request.mockRejectedValueOnce(new Error("offline"));
  render(<PreviousEmploymentsPanel onLinked={linked} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("non disponibile");
});
