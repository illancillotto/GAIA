import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import AccountActivationPage from "@/app/auth/attiva-account/[token]/page";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  push: vi.fn(),
  routeToken: "invite-token" as string | string[] | undefined,
}));

vi.mock("@/lib/api", () => ({
  getApiBaseUrl: () => "/api",
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ token: mocks.routeToken }),
  useRouter: () => ({ push: mocks.push }),
}));

type FakeResponse = {
  ok: boolean;
  statusText?: string;
  json: () => Promise<unknown>;
};

function jsonResponse(ok: boolean, body: unknown, statusText?: string): FakeResponse {
  return { ok, statusText, json: () => Promise.resolve(body) };
}

function brokenJsonResponse(ok: boolean, statusText?: string): FakeResponse {
  return { ok, statusText, json: () => Promise.reject(new Error("invalid json")) };
}

const INFO = {
  user_id: 7,
  username: "mrossi",
  email: "mrossi@example.test",
  full_name: "Mario Rossi",
  already_activated: false,
};

function fillPasswords(password: string, confirm: string) {
  fireEvent.change(screen.getByPlaceholderText("Minimo 8 caratteri"), { target: { value: password } });
  fireEvent.change(screen.getByPlaceholderText("Ripeti la password"), { target: { value: confirm } });
}

async function renderForm() {
  mocks.fetch.mockResolvedValueOnce(jsonResponse(true, INFO));
  render(<AccountActivationPage />);
  await screen.findByRole("heading", { name: "Attiva il tuo account GAIA" });
}

describe("AccountActivationPage", () => {
  beforeEach(() => {
    mocks.fetch.mockReset();
    mocks.push.mockReset();
    mocks.routeToken = "invite-token";
    vi.stubGlobal("fetch", mocks.fetch);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  test.each([
    ["string token", "invite-token", "/api/auth/user-invite/invite-token"],
    ["array token", ["array-token", "ignored"], "/api/auth/user-invite/array-token"],
  ])("loads invite info for a %s", async (_label, routeToken, expectedUrl) => {
    mocks.routeToken = routeToken;
    await renderForm();

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledWith(expectedUrl, { cache: "no-store" });
    expect(screen.getByText("mrossi").tagName).toBe("STRONG");
    expect(screen.getByText(/mrossi@example\.test/)).toBeTruthy();
    expect(screen.getByText("Nuova password").tagName).toBe("LABEL");
    expect(screen.getByText("Conferma password").tagName).toBe("LABEL");
    for (const placeholder of ["Minimo 8 caratteri", "Ripeti la password"]) {
      const input = screen.getByPlaceholderText(placeholder) as HTMLInputElement;
      expect(input.type).toBe("password");
      expect(input.required).toBe(true);
      expect(input.getAttribute("autocomplete")).toBe("new-password");
    }
    const submit = screen.getByRole("button", { name: "Attiva account" }) as HTMLButtonElement;
    expect(submit.type).toBe("submit");
    expect(submit.disabled).toBe(false);
  });

  test("shows loading forever without fetching when the token is missing", () => {
    mocks.routeToken = undefined;
    render(<AccountActivationPage />);

    expect(screen.getByText("Caricamento in corso...")).toBeTruthy();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  test.each([
    ["detail from payload", jsonResponse(false, { detail: "Invito scaduto" }, "Gone"), "Invito scaduto"],
    ["statusText when detail is missing", jsonResponse(false, {}, "Gone"), "Gone"],
    ["statusText when json is invalid", brokenJsonResponse(false, "Not Found"), "Not Found"],
    ["generic fallback without statusText", brokenJsonResponse(false), "Errore"],
  ])("shows the invalid link card using the %s", async (_label, response, message) => {
    mocks.fetch.mockResolvedValueOnce(response);
    render(<AccountActivationPage />);

    expect(await screen.findByRole("heading", { name: "Link non valido" })).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("falls back to a generic load error when fetch rejects with a non-Error", async () => {
    mocks.fetch.mockRejectedValueOnce("network down");
    render(<AccountActivationPage />);

    expect(await screen.findByRole("heading", { name: "Link non valido" })).toBeTruthy();
    expect(screen.getByText("Errore")).toBeTruthy();
  });

  test("shows the already activated card and routes to login", async () => {
    mocks.fetch.mockResolvedValueOnce(jsonResponse(true, { ...INFO, already_activated: true }));
    render(<AccountActivationPage />);

    expect(await screen.findByRole("heading", { name: "Account già attivato" })).toBeTruthy();
    expect(screen.getByText("Questo link non è più utilizzabile. Accedi normalmente.")).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Vai al login" }));
    expect(mocks.push).toHaveBeenCalledWith("/login");
  });

  test.each([
    ["mismatched passwords", "password-1", "password-2", "Le password non coincidono"],
    ["short password", "short", "short", "La password deve essere di almeno 8 caratteri"],
    ["short and mismatched passwords", "short", "other", "Le password non coincidono"],
  ])("rejects %s without calling the API", async (_label, password, confirm, message) => {
    await renderForm();
    fillPasswords(password, confirm);
    fireEvent.submit(screen.getByRole("button", { name: "Attiva account" }).closest("form") as HTMLFormElement);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText(message).tagName).toBe("P");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  test("activates the account, shows the busy state and routes to login", async () => {
    await renderForm();
    let resolveActivation: (value: FakeResponse) => void = () => undefined;
    mocks.fetch.mockReturnValueOnce(
      new Promise<FakeResponse>((resolve) => {
        resolveActivation = resolve;
      }),
    );
    fillPasswords("password-ok", "password-ok");
    fireEvent.submit(screen.getByRole("button", { name: "Attiva account" }).closest("form") as HTMLFormElement);

    const busy = (await screen.findByRole("button", { name: "Attivazione in corso..." })) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(mocks.fetch).toHaveBeenLastCalledWith("/api/auth/user-invite/invite-token/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "password-ok" }),
      cache: "no-store",
    });

    resolveActivation(jsonResponse(true, { user_id: 7, username: "mrossi", message: "ok" }));

    expect(await screen.findByRole("heading", { name: "Account attivato" })).toBeTruthy();
    expect(screen.getByText("Puoi ora accedere a GAIA con password o Google.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Vai al login" }));
    expect(mocks.push).toHaveBeenCalledWith("/login");
  });

  test.each([
    ["detail from payload", jsonResponse(false, { detail: "Token consumato" }, "Conflict"), "Token consumato"],
    ["statusText when detail is missing", jsonResponse(false, null, "Conflict"), "Conflict"],
    ["statusText when json is invalid", brokenJsonResponse(false, "Bad Gateway"), "Bad Gateway"],
    ["generic fallback without statusText", brokenJsonResponse(false), "Errore"],
  ])("shows the activation error using the %s", async (_label, response, message) => {
    await renderForm();
    mocks.fetch.mockResolvedValueOnce(response);
    fillPasswords("password-ok", "password-ok");
    fireEvent.submit(screen.getByRole("button", { name: "Attiva account" }).closest("form") as HTMLFormElement);

    expect(await screen.findByText(message)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Attiva account" })).toBeTruthy());
    expect(screen.queryByRole("heading", { name: "Account attivato" })).toBeNull();
  });

  test("shows a generic activation error when fetch rejects with a non-Error", async () => {
    await renderForm();
    mocks.fetch.mockRejectedValueOnce("offline");
    fillPasswords("password-ok", "password-ok");
    fireEvent.submit(screen.getByRole("button", { name: "Attiva account" }).closest("form") as HTMLFormElement);

    expect(await screen.findByText("Errore durante l'attivazione")).toBeTruthy();
  });

  test("clears a previous submit error on the next attempt", async () => {
    await renderForm();
    fillPasswords("password-1", "password-2");
    fireEvent.submit(screen.getByRole("button", { name: "Attiva account" }).closest("form") as HTMLFormElement);
    expect(await screen.findByText("Le password non coincidono")).toBeTruthy();

    mocks.fetch.mockResolvedValueOnce(jsonResponse(true, { user_id: 7, username: "mrossi", message: "ok" }));
    fillPasswords("password-ok", "password-ok");
    fireEvent.submit(screen.getByRole("button", { name: "Attiva account" }).closest("form") as HTMLFormElement);

    expect(await screen.findByRole("heading", { name: "Account attivato" })).toBeTruthy();
    expect(screen.queryByText("Le password non coincidono")).toBeNull();
  });
});
