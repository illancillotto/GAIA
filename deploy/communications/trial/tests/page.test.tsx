import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Layout, { metadata } from "../ui/layout";
import Trials from "../ui/page";

const m = vi.hoisted(() => ({ token: vi.fn(), accounts: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: m.token }));
vi.mock("@/lib/communications-api", () => ({ communications: m.accounts }));
vi.mock("@/lib/api", () => ({ request: m.create }));
vi.mock("@/components/communications/workspace", () => ({ ChannelWorkspace: () => <div>Elenco prove</div> }));
afterEach(() => vi.resetAllMocks());

it("offers GAIA login to an anonymous or unauthorized operator", async () => {
  m.token.mockReturnValueOnce(null).mockReturnValue("test");
  const first = render(<Trials />);
  expect(screen.getByRole("link", {name:"Accedi a GAIA"})).toHaveAttribute("href", "/login");
  first.unmount();
  m.accounts.mockRejectedValue(new Error("Permesso mancante"));
  render(<Trials />);
  expect(await screen.findByText(/Permesso mancante/)).toBeVisible();
});

it("retries a generation with the original UUID and starts another for a new recipient", async () => {
  m.token.mockReturnValue("authorized");
  m.accounts.mockResolvedValue([]);
  m.create.mockRejectedValueOnce(new Error("Temporaneamente occupato")).mockRejectedValueOnce("indisponibile");
  let finish!: (value: {numero:string}) => void;
  m.create.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<Trials />);
  const input = await screen.findByLabelText("PEC destinataria");
  fireEvent.change(input, {target:{value:"uno@example.org"}});
  const button = screen.getByRole("button", {name:"Prepara un nuovo avviso"});
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Temporaneamente occupato");
  fireEvent.click(button);
  await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Preparazione non riuscita"));
  expect(m.create.mock.calls[0][1].body).toEqual(m.create.mock.calls[1][1].body);
  fireEvent.change(input,{target:{value:"due@example.org"}});
  fireEvent.click(button);
  expect(await screen.findByRole("button",{name:"Preparazione del PDF…"})).toBeDisabled();
  finish({numero:"990210000000001"});
  expect(await screen.findByText("990210000000001")).toBeVisible();
  const [path, options] = m.create.mock.calls[2];
  expect(path).toBe("/collaudo-pec/nuova");
  expect(options.headers.Authorization).toBe("Bearer authorized");
  const body = JSON.parse(options.body);
  expect(body.recipient).toBe("due@example.org");
  expect(body.request_id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  expect(body.request_id).not.toBe(JSON.parse(m.create.mock.calls[0][1].body).request_id);
});

it("identifies the trial site and renders the provided page", () => {
  const page = Layout({children:"prova"});
  expect(metadata.title).toContain("Prove invio PEC");
  expect(page.props.lang).toBe("it");
  expect(page.props.children.props.children).toBe("prova");
});

it("prepares an ordinary email for the entered address and opens the email workspace", async () => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "/api/prove-email");
  try {
    m.token.mockReturnValue("authorized");
    m.accounts.mockResolvedValue([]);
    m.create.mockResolvedValue({numero: "990220000000001"});
    render(<Trials />);
    const input = await screen.findByLabelText("Email destinataria");
    expect(screen.getByRole("link", {name:"Torna a Invio Email"})).toHaveAttribute("href", "/ruolo/tributi/solleciti/email");
    fireEvent.change(input, {target:{value:"collega@example.org"}});
    fireEvent.click(screen.getByRole("button", {name:"Prepara un nuovo avviso"}));
    expect(await screen.findByText("990220000000001")).toBeVisible();
    expect(m.create.mock.calls[0][0]).toBe("/collaudo-email/nuova");
    expect(JSON.parse(m.create.mock.calls[0][1].body).recipient).toBe("collega@example.org");
  } finally {
    vi.unstubAllEnvs();
  }
});
