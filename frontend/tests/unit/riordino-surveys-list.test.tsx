import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import IndaginePage from "@/app/riordino/indagini/[id]/page";
import IndaginiPage from "@/app/riordino/indagini/page";
import { parseFogli, toAreaRows, toLetterArea } from "@/components/riordino/surveys/letter-area";
import { mockSurveyServer, person, survey } from "./riordino-surveys-fixtures";

const mocks = vi.hoisted(() => ({ server: {} as Record<string, ReturnType<typeof vi.fn>>, session: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/riordino-survey-api", () => Object.fromEntries(["readSurvey", "sendSurvey", "uploadSurveyFile", "readSurveyFile", "downloadSurveyFile", "openSurveyPdf"].map((key) => [key, (...args: unknown[]) => mocks.server[key](...args)])));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: mocks.session }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }), useParams: () => ({ id: "s1" }) }));
vi.mock("@/components/riordino/module-page", () => ({
  RiordinoModulePage: ({ title, description, requiredSection, children }: { title: string; description: string; requiredSection: string; children: React.ReactNode }) => <main data-section={requiredSection}><h1>{title}</h1><p>{description}</p>{children}</main>,
}));

const DISTRICTS = [{ code: "28", name: "Prova", parcel_count: 12 }, { code: "8", name: null, parcel_count: 3 }];
const READ = "riordino.indagini";
const session = (...granted: string[]) => ({ status: "ready", token: "t", grantedSectionKeys: granted });
const serve = (answers: Record<string, unknown>) => { mocks.server = mockSurveyServer(answers); };

describe("surveys list", () => {
  beforeEach(() => {
    mocks.push.mockReset();
    mocks.session.mockReturnValue(session(READ, `${READ}.manage`));
    serve({ "": [survey(), survey({ id: "s2", title: "Altra", district_code: "8", district_name: null })], "/districts": DISTRICTS });
  });

  test("shows the figures of each survey and searches them", async () => {
    render(<IndaginiPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento indagini");
    const card = await screen.findByRole("link", { name: /Indagine 28/ });
    expect(card).toHaveAttribute("href", "/riordino/indagini/s1");
    expect(within(card).getByText("Da convocare").nextSibling).toHaveTextContent("2");
    expect(screen.getByRole("main")).toHaveAttribute("data-section", READ);
    fireEvent.change(screen.getByLabelText("Cerca indagine"), { target: { value: "prova" } });
    expect(screen.queryByRole("link", { name: /Altra/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Cerca indagine"), { target: { value: "zzz" } });
    expect(screen.getByText("Nessuna indagine trovata.")).toBeInTheDocument();
  });

  test("waits for the session and hides the creation to who only reads", async () => {
    mocks.session.mockReturnValue({ status: "checking", token: null, grantedSectionKeys: [] });
    const { rerender } = render(<IndaginiPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");
    mocks.session.mockReturnValue(session(READ));
    serve({ "": [] });
    rerender(<IndaginiPage />);
    expect(await screen.findByText("Nessuna indagine")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuova indagine" })).toBeNull();
  });

  test("reports a failed reading", async () => {
    serve({ "": new Error("Server spento") });
    render(<IndaginiPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Server spento");
  });

  test("creates a survey with the sheets of the letter", async () => {
    render(<IndaginiPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nuova indagine" }));
    const dialog = screen.getByRole("dialog", { name: "Nuova indagine" });
    await within(dialog).findByRole("option", { name: "28 · Prova (12 particelle)" });
    fireEvent.change(within(dialog).getByLabelText("Titolo"), { target: { value: " Nuova " } });
    fireEvent.change(within(dialog).getByLabelText("Distretto"), { target: { value: "28" } });
    fireEvent.change(within(dialog).getByLabelText("Comune 1"), { target: { value: "Uras" } });
    fireEvent.submit(within(dialog).getByRole("form"));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("sia il comune sia i fogli");
    fireEvent.click(within(dialog).getByRole("button", { name: "Aggiungi comune" }));
    fireEvent.change(within(dialog).getByLabelText("Fogli 2"), { target: { value: "1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Togli comune 2" }));
    fireEvent.change(within(dialog).getByLabelText("Fogli 1"), { target: { value: "8, 9" } });
    let answer: (value: unknown) => void = () => undefined;
    mocks.server.sendSurvey.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    fireEvent.submit(within(dialog).getByRole("form"));
    expect(await within(dialog).findByText(/mezzo minuto/)).toBeInTheDocument();
    expect(mocks.server.sendSurvey).toHaveBeenCalledWith("t", "POST", "", { title: "Nuova", district_code: "28", letter_area: [{ comune: "Uras", fogli: ["8", "9"] }] });
    answer(survey({ id: "s9" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/riordino/indagini/s9"));
    fireEvent.keyDown(window, { key: "a" });
    expect(dialog).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(dialog).not.toBeInTheDocument();
  });

  test("sheets accept lists and ranges", () => {
    expect(parseFogli("8, 9;10 13 - 15, 9")).toEqual(["8", "9", "10", "13", "14", "15"]);
    expect(parseFogli("15-13, 1-999, A")).toEqual(["15-13", "1-999", "A"]);
    expect(toAreaRows([])).toEqual([{ comune: "", fogli: "" }]);
    expect(toLetterArea([{ comune: " ", fogli: "" }])).toEqual([]);
    expect(toLetterArea([{ comune: "", fogli: "8" }])).toBeNull();
  });
});

describe("survey page", () => {
  beforeEach(() => mocks.session.mockReturnValue(session(READ, `${READ}.manage`)));

  test("keeps every opened tab on the page and names the survey", async () => {
    serve({ "/s1": survey(), "/s1/contacts": { items: [person()], total: 1 }, "/s1/poste/lots": { items: [] }, "/s1/poste/accounts": [] });
    render(<IndaginePage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Indagine");
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento indagine");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Indagine 28"));
    expect(screen.getByText("Distretto 28 · Prova")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Lettera" }));
    fireEvent.change(screen.getByLabelText("Oggetto"), { target: { value: "Da non perdere" } });
    fireEvent.click(screen.getByRole("tab", { name: "Dichiarazioni" }));
    fireEvent.click(screen.getByRole("tab", { name: "Lettera" }));
    expect(screen.getByLabelText("Oggetto")).toHaveValue("Da non perdere");
  });

  test("a failed reload keeps the page, a failed first reading says why", async () => {
    const answers: Record<string, unknown> = { "/s1": survey(), "/s1/contacts": { items: [person()], total: 1 } };
    serve(answers);
    const { unmount } = render(<IndaginePage />);
    await screen.findByRole("button", { name: "ESEMPIO ANNA" });
    answers["/s1"] = new Error("Rete assente");
    answers["/s1/contacts"] = new Error("Rete assente");
    mocks.server.sendSurvey.mockResolvedValue({ changed: 1, selected_total: 1 });
    fireEvent.click(screen.getByRole("checkbox", { name: "Convoca ESEMPIO ANNA" }));
    expect(await screen.findByText("Rete assente")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ESEMPIO ANNA" })).toBeInTheDocument();
    unmount();
    render(<IndaginePage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Rete assente");
  });
});
