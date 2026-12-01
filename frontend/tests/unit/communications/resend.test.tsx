import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "@/app/ruolo/tributi/solleciti/registro/[messageId]/reinvia/page";
import { ResendPage } from "@/components/communications/resend";
import { account, message } from "./fixtures";
const mocks = vi.hoisted(() => ({ api: vi.fn(), session: vi.fn() }));
vi.mock("@/lib/communications-api", () => ({ communications: mocks.api }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: mocks.session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/communications/composer", () => ({ CommunicationComposer: ({ message: value }: { message: typeof message }) => <p>Revisione {value.id}</p> }));
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockReturnValue({ token: "token" }); });
afterEach(cleanup);

it.each([true,false])("opens a new revision for explicit approval (override %s)", async override => {
  const source = { ...message, eligibility_override: override ? { reason: "Primo motivo" } : null };
  mocks.api.mockImplementation((_token, path) => Promise.resolve(path === "/accounts" ? [account] : path.endsWith("resend") ? { ...source, id:"new" } : source));
  render(await Page({ params: Promise.resolve({ messageId: source.id }) }));
  const submit = await screen.findByText("Prepara reinvio");
  if (override) {
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo della nuova deroga"), {target:{value:"  Copia richiesta  "}});
  }
  expect(mocks.api.mock.calls.every(([, path]) => !path.endsWith("resend"))).toBe(true);
  fireEvent.click(submit);
  expect(await screen.findByText("Revisione new")).toBeVisible();
  expect(mocks.api).toHaveBeenLastCalledWith("token", "/messages/message/resend", { expected_version: 1, reason: override ? "Copia richiesta" : null });
});

it("shows a preparation conflict and allows correction and retry", async () => {
  mocks.api.mockResolvedValueOnce(message).mockResolvedValueOnce([account])
    .mockRejectedValueOnce(new Error("Dati cambiati")).mockRejectedValueOnce("offline");
  render(<ResendPage messageId="message" />);
  fireEvent.click(await screen.findByText("Prepara reinvio"));
  expect(await screen.findByText("Dati cambiati")).toBeVisible();
  fireEvent.click(screen.getByText("Prepara reinvio"));
  expect(await screen.findByText("Preparazione del reinvio fallita.")).toBeVisible();
});

it("loads only for a session, discards late results, and reports a load failure", async () => {
  let complete!: (result: unknown) => void, fail!: (e: Error) => void;
  mocks.session.mockReturnValue({ token:null });
  const view=render(<ResendPage messageId="one" />);
  expect(mocks.api).not.toHaveBeenCalled();
  mocks.session.mockReturnValue({ token:"token" });
  mocks.api.mockImplementationOnce(() => new Promise(resolve => { complete=resolve; })).mockResolvedValueOnce([])
    .mockImplementationOnce(() => new Promise((_resolve,reject) => { fail=reject; })).mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error()).mockResolvedValueOnce([]);
  for (const id of ["one","two","three"]) view.rerender(<ResendPage messageId={id} />);
  expect(await screen.findByText("Impossibile caricare la comunicazione.")).toBeVisible();
  await act(async () => {complete(message); fail(new Error());});
  expect(screen.queryByText("Prepara reinvio")).not.toBeInTheDocument();
});
