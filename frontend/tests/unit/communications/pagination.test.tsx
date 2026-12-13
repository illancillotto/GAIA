import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommunicationsAccess } from "@/components/communications/workspace";
import type { Candidate } from "@/types/communications";
import { candidate, session } from "./fixtures";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/communications-api", () => ({ communications: mocks.api }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: () => session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/communications/composer", () => ({ CommunicationComposer: () => null }));
vi.mock("@/components/communications/source-preview", () => ({ SourcePreview: () => null }));

let reachEnd: ((visible?: boolean) => void) | null;
let source: Candidate[];
let requested: string[];
beforeEach(() => {
  reachEnd = null; requested = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { reachEnd = (visible = true) => callback([{ isIntersecting: visible }]); }
    observe() {}
    disconnect() { reachEnd = null; }
  });
  mocks.api.mockImplementation(async (_token: string, path: string) => path.includes("candidates?") ? servePage(path) : []);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

function notices(count: number): Candidate[] {
  return Array.from({ length: count }, (_, i) => ({ ...candidate, id: `candidate-${i + 1}`, notice_number: `${i + 1}/2021` }));
}
function servePage(path: string) {
  const query = new URL(path, "http://localhost").searchParams;
  const [page, size] = [Number(query.get("page")), Number(query.get("page_size"))];
  requested.push(`${page}/${size}`);
  return { total: source.length, items: source.slice((page - 1) * size, page * size) };
}
const shown = () => Array.from(document.querySelectorAll("tbody tr"), row => row.getAttribute("aria-label"));
const labels = (items: Candidate[]) => items.map(item => `Apri avviso ${item.notice_number}`);
const scroll = () => act(async () => reachEnd!());

it.each([["pec", 130], ["email", 110]] as const)("loads every %s notice while scrolling, then refreshes all rows in place", async (channel, total) => {
  source = notices(total);
  render(<CommunicationsAccess channel={channel} />);
  await screen.findByText(`Mostrati 25 di ${total}`);
  await waitFor(() => expect(reachEnd).not.toBeNull());
  await act(async () => reachEnd!(false));
  expect(requested).toEqual(["1/25"]);
  for (let count = 50; count < total + 25; count += 25) {
    await scroll();
    expect(screen.getByText(`Mostrati ${Math.min(count, total)} di ${total}`)).toBeInTheDocument();
  }
  expect(shown()).toEqual(labels(source));
  expect(requested).toEqual(Array.from({ length: Math.ceil(total / 25) }, (_, i) => `${i + 1}/25`));
  expect(reachEnd).toBeNull();
  expect(screen.queryByText("Carica altri")).toBeNull();

  const container = document.querySelector("table")!.parentElement!;
  container.scrollTop = 900;
  requested = [];
  source = source.map(item => ({ ...item, display_name: "Aggiornato" }));
  await act(async () => fireEvent.click(screen.getByText("Aggiorna stati")));
  expect(screen.getAllByText("Aggiornato")).toHaveLength(total);
  expect(requested).toEqual(Array.from({ length: Math.ceil(total / 100) }, (_, i) => `${i + 1}/100`));
  expect(container.scrollTop).toBe(900);

  fireEvent.change(screen.getByLabelText("Gestione STEP"), { target: { value: "" } });
  await screen.findByText(`Mostrati 25 di ${total}`);
  expect(container.scrollTop).toBe(0);
});

it("keeps the loaded depth when a refresh spans more than one server page", async () => {
  source = notices(230);
  render(<CommunicationsAccess channel="pec" />);
  await screen.findByText("Mostrati 25 di 230");
  for (let i = 0; i < 4; i++) await scroll();
  await act(async () => fireEvent.click(screen.getByText("Aggiorna stati")));
  expect(shown()).toEqual(labels(source.slice(0, 125)));
  await scroll();
  expect(shown()).toEqual(labels(source.slice(0, 150)));
});

it.each([
  ["a notice leaves the filter", (items: Candidate[]) => items.slice(1)],
  ["one notice enters while another leaves", (items: Candidate[]) => [{ ...candidate, id: "new", notice_number: "new" }, ...items.slice(0, -1)]],
])("skips and repeats nothing when %s between two blocks", async (_case, change) => {
  source = notices(80);
  render(<CommunicationsAccess channel="pec" />);
  await screen.findByText("Mostrati 25 di 80");
  source = change(source);
  await scroll();
  expect(requested).toEqual(["1/25", "2/25", "1/50"]);
  expect(shown()).toEqual(labels(source.slice(0, 50)));
});

it("stops automatic loading after an error and retries from the button", async () => {
  source = notices(30);
  render(<CommunicationsAccess channel="pec" />);
  await screen.findByText("Mostrati 25 di 30");
  mocks.api.mockRejectedValueOnce(new Error("Rete non disponibile"));
  await scroll();
  expect(screen.getByRole("alert")).toHaveTextContent("Rete non disponibile");
  expect(shown()).toHaveLength(25);
  expect(reachEnd).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Riprova" })));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(shown()).toEqual(labels(source));
});

it("ignores a late block after the filters changed", async () => {
  source = notices(60);
  render(<CommunicationsAccess channel="pec" />);
  await screen.findByText("Mostrati 25 di 60");
  let finish!: (value: unknown) => void;
  mocks.api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await scroll();
  expect(screen.getByRole("button", { name: "Caricamento…" })).toBeDisabled();
  const late = { total: 60, items: source.slice(25, 50) };
  source = source.slice(50);
  fireEvent.change(screen.getByLabelText("Gestione STEP"), { target: { value: "true" } });
  await screen.findByText("Mostrati 10 di 10");
  await act(async () => finish(late));
  expect(shown()).toEqual(labels(source));
});

it("limits automatic status checks to 25 pending messages", async () => {
  vi.useFakeTimers();
  try {
    source = notices(50).map(item => ({ ...item, message_id: `message-${item.id}`, communication_state: "queued" }));
    await act(async () => { render(<CommunicationsAccess channel="pec" />); });
    await scroll();
    expect(shown()).toHaveLength(50);
    mocks.api.mockClear();
    mocks.api.mockResolvedValue({ state: "queued" });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(mocks.api.mock.calls.filter(([, path]) => path.startsWith("/messages/"))).toHaveLength(25);
  } finally { cleanup(); vi.useRealTimers(); }
});
