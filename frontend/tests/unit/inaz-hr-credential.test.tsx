import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { ApiError } from "@/lib/api/core";
import { InazHrCredential } from "@/components/presenze/inaz-hr-credential";

const { session, request } = vi.hoisted(() => ({ session: vi.fn(), request: vi.fn() }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/lib/api/core", async (original) => ({ ...await original<typeof import("@/lib/api/core")>(), request }));

beforeEach(() => {
  session.mockReset().mockReturnValue({ token: "test", currentUser: { role: "super_admin" } });
  request.mockReset();
});

test.each([{ role: "operator" }, null])("hides administrative credentials for %s", (currentUser) => {
  session.mockReturnValue({ token: null, currentUser });
  render(<InazHrCredential />);
  expect(screen.queryByRole("form")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

test("stores, rotates and revokes in the dedicated vault", async () => {
  request.mockResolvedValueOnce({ username: null }).mockResolvedValue(undefined);
  render(<InazHrCredential />);
  await screen.findByText("Credenziale da configurare.");
  fireEvent.change(screen.getByLabelText("Utente INAZ"), { target: { value: " admin-test " } });
  fireEvent.change(screen.getByLabelText("Password INAZ"), { target: { value: "synthetic" } });
  fireEvent.click(screen.getByText("Salva credenziale HR"));
  expect(await screen.findByText("admin-test")).toBeTruthy();
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ username: "admin-test", password: "synthetic" });
  expect(screen.queryByLabelText("Password INAZ")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  expect(screen.getByLabelText("Utente INAZ")).toHaveValue("admin-test");
  expect(screen.getByLabelText("Password INAZ")).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
  expect(screen.queryByLabelText("Password INAZ")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Modifica" }));
  fireEvent.click(screen.getByRole("button", { name: "Rimuovi credenziale HR" }));
  expect(await screen.findByText("Credenziale rimossa.")).toBeTruthy();
  expect(request.mock.lastCall?.[1].method).toBe("DELETE");
});

test("reports load and mutation failures", async () => {
  request.mockRejectedValue(new Error("internal"));
  render(<InazHrCredential />);
  await screen.findByText("Lettura della configurazione non riuscita.");
  fireEvent.submit(screen.getByText("Salva credenziale HR").closest("form")!);
  await screen.findByText("Modifica della credenziale non riuscita.");
});

test("loads an existing account", async () => {
  request.mockResolvedValue({ username: "existing" });
  render(<InazHrCredential />);
  await screen.findByText("existing");
});

test.each([true, false])("ignores an obsolete load result, rejected=%s", async (reject) => {
  let finish!: () => void;
  request.mockImplementationOnce(() => new Promise((ok, fail) => {
    finish = () => reject ? fail(new Error("closed")) : ok({ username: "old" });
  }));
  const view = render(<InazHrCredential />);
  await waitFor(() => expect(request).toHaveBeenCalled());
  view.unmount();
  await act(async () => finish());
});

test("tests the saved HR account once and reports progress", async () => {
  let complete!: () => void;
  request.mockResolvedValueOnce({ username: "existing" })
    .mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve; }));
  render(<InazHrCredential />);
  fireEvent.click(await screen.findByRole("button", { name: "Test" }));
  expect(screen.getByRole("button", { name: "Test in corso…" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Modifica" })).toBeDisabled();
  expect(request).toHaveBeenLastCalledWith("/presenze/inaz-hr/credential/test", {
    method: "POST", headers: { Authorization: "Bearer test" },
  });
  await act(async () => complete());
  expect(await screen.findByText("Accesso a INAZ verificato.")).toBeVisible();
});

test.each([
  [new ApiError("private", undefined, 428), /cambio password/],
  [new ApiError("private", undefined, 409), /verifica interattiva/],
  [new ApiError("private", undefined, 422), /Accesso a INAZ non confermato/],
  [new ApiError("private", undefined, 404), /non è più configurata/],
  [new ApiError("private", undefined, 503), /Test non disponibile/],
  [new ApiError("private"), /Controlla la connessione/],
  [new Error("private"), /Controlla la connessione/],
])("handles failed tests without showing diagnostics", async (error, expected) => {
  request.mockResolvedValueOnce({ username: "existing" }).mockRejectedValueOnce(error);
  render(<InazHrCredential />);
  fireEvent.click(await screen.findByRole("button", { name: "Test" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(expected);
  expect(screen.queryByText("private")).toBeNull();
  expect(screen.getByRole("button", { name: "Test" })).toBeEnabled();
});
