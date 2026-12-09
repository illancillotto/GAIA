import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Page from "@/app/ruolo/scarichi/comunicazioni/[messageId]/page";
import { ScarichiMessagePage } from "@/components/ruolo/scarichi/message-page";

const mocks = vi.hoisted(() => ({ session: vi.fn(), communications: vi.fn(), readScarichi: vi.fn(), composer: vi.fn() }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: mocks.session }));
vi.mock("@/lib/communications-api", () => ({ communications: mocks.communications }));
vi.mock("@/lib/ruolo-scarichi-api", () => ({ readScarichi: mocks.readScarichi }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/communications/composer", () => ({
  CommunicationComposer: (props: { message: { version: number }; accounts: unknown[]; canEdit: boolean; onChange: (value: unknown) => void }) => {
    mocks.composer(props);
    return <button type="button" onClick={() => props.onChange({ ...props.message, version: props.message.version + 1 })}>
      Revisione {props.message.version} · account {props.accounts.length} · {props.canEdit ? "modificabile" : "sola lettura"}
    </button>;
  },
}));

const MESSAGE = { id: "m1", version: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockReturnValue({ token: "token", grantedSectionKeys: ["ruolo.scarichi.view", "ruolo.scarichi.approve"] });
  mocks.communications.mockResolvedValue(MESSAGE);
  mocks.readScarichi.mockResolvedValue({ accounts: [{ id: "a1" }] });
});

describe("scarichi message page", () => {
  it("lets an approver work on the message with the scarichi accounts", async () => {
    render(<ScarichiMessagePage messageId="m1" />);
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento comunicazione");
    const composer = await screen.findByRole("button", { name: /Revisione 1/ });
    expect(composer).toHaveTextContent("account 1 · modificabile");
    expect(mocks.communications).toHaveBeenCalledWith("token", "/messages/m1", undefined, "GET", expect.any(AbortSignal));
    expect(mocks.readScarichi).toHaveBeenCalledWith("token", "/pec/options");
    act(() => composer.click());
    expect(await screen.findByRole("button", { name: /Revisione 2/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Torna agli scarichi" })).toHaveAttribute("href", "/ruolo/scarichi");
  });

  it("is read-only without the approval section and reports load errors", async () => {
    mocks.session.mockReturnValue({ token: "token", grantedSectionKeys: undefined });
    const { unmount } = render(<ScarichiMessagePage messageId="m1" />);
    expect(await screen.findByRole("button", { name: /sola lettura/ })).toHaveTextContent("account 0");
    expect(mocks.readScarichi).not.toHaveBeenCalled();
    unmount();
    mocks.communications.mockRejectedValue(new Error("Section access denied"));
    render(<ScarichiMessagePage messageId="m2" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Section access denied");
  });

  it("ignores results after leaving and waits for the session", async () => {
    let resolve: (value: unknown) => void = () => {};
    mocks.communications.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { unmount } = render(<ScarichiMessagePage messageId="m1" />);
    unmount();
    await act(async () => resolve(MESSAGE));
    let reject: (reason: Error) => void = () => {};
    mocks.communications.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    const second = render(<ScarichiMessagePage messageId="m1" />);
    second.unmount();
    await act(async () => reject(new Error("tardi")));
    expect(mocks.composer).not.toHaveBeenCalled();
    mocks.session.mockReturnValue({ token: null, grantedSectionKeys: [] });
    render(<ScarichiMessagePage messageId="m1" />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("routes the message id from the URL", async () => {
    render(await Page({ params: Promise.resolve({ messageId: "m9" }) }));
    await waitFor(() => expect(mocks.communications).toHaveBeenCalledWith("token", "/messages/m9", undefined, "GET", expect.any(AbortSignal)));
  });
});
