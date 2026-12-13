import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import RiordinoConfigPage from "@/app/riordino/configurazione/page";
import type { RiordinoDocumentTypeConfig, RiordinoIssueTypeConfig } from "@/types/riordino";

const mocks = vi.hoisted(() => ({
  createDocumentType: vi.fn(),
  createIssueType: vi.fn(),
  deleteDocumentType: vi.fn(),
  deleteIssueType: vi.fn(),
  listDocumentTypes: vi.fn(),
  listIssueTypes: vi.fn(),
  listMunicipalities: vi.fn(),
  updateDocumentType: vi.fn(),
  updateIssueType: vi.fn(),
  getStoredAccessToken: vi.fn(),
  modulePageProps: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => ({
  createRiordinoDocumentType: mocks.createDocumentType,
  createRiordinoIssueType: mocks.createIssueType,
  deleteRiordinoDocumentType: mocks.deleteDocumentType,
  deleteRiordinoIssueType: mocks.deleteIssueType,
  listRiordinoDocumentTypes: mocks.listDocumentTypes,
  listRiordinoIssueTypes: mocks.listIssueTypes,
  listRiordinoMunicipalities: mocks.listMunicipalities,
  updateRiordinoDocumentType: mocks.updateDocumentType,
  updateRiordinoIssueType: mocks.updateIssueType,
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/components/riordino/module-page", () => ({
  RiordinoModulePage: ({ children, ...props }: { children: ReactNode }) => {
    mocks.modulePageProps(props);
    return <div>{children}</div>;
  },
}));

const DOCUMENT_TYPE: RiordinoDocumentTypeConfig = {
  id: "doc-1",
  code: "DOC",
  label: "Documento base",
  description: "Descrizione documento",
  is_active: true,
  sort_order: 3,
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
};

const INACTIVE_DOCUMENT_TYPE: RiordinoDocumentTypeConfig = {
  ...DOCUMENT_TYPE,
  id: "doc-2",
  code: "DOC2",
  label: "Documento spento",
  description: null,
  is_active: false,
  sort_order: 4,
};

const ISSUE_TYPE: RiordinoIssueTypeConfig = {
  id: "issue-1",
  code: "ISS",
  label: "Issue base",
  category: "technical",
  default_severity: "high",
  description: "Descrizione issue",
  is_active: true,
  sort_order: 5,
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
};

const INACTIVE_ISSUE_TYPE: RiordinoIssueTypeConfig = {
  ...ISSUE_TYPE,
  id: "issue-2",
  code: "ISS2",
  label: "Issue spenta",
  description: null,
  is_active: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function renderLoaded() {
  render(<RiordinoConfigPage />);
  await screen.findByText("Documento base");
  await screen.findByText("Issue base");
  await screen.findByText("Comune A");
  await waitFor(() => expect(mocks.listMunicipalities).toHaveBeenCalledTimes(1));
}

function documentCard() {
  return screen.getByText("Tipologie documento").closest("article") as HTMLElement;
}

function issueCard() {
  return screen.getByText("Tipologie issue").closest("article") as HTMLElement;
}

function rowOf(label: string) {
  return screen.getByText(label).closest("div.rounded-xl") as HTMLElement;
}

async function waitForRefresh(times: number) {
  await waitFor(() => {
    expect(mocks.listDocumentTypes).toHaveBeenCalledTimes(times);
    expect(mocks.listIssueTypes).toHaveBeenCalledTimes(times);
    expect(mocks.listMunicipalities).toHaveBeenCalledTimes(times);
  });
}

describe("Riordino configurazione page (R344 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token-1");
    mocks.listDocumentTypes.mockResolvedValue([DOCUMENT_TYPE, INACTIVE_DOCUMENT_TYPE]);
    mocks.listIssueTypes.mockResolvedValue([ISSUE_TYPE, INACTIVE_ISSUE_TYPE]);
    mocks.listMunicipalities.mockResolvedValue(["Comune A", "Comune B"]);
    mocks.createDocumentType.mockResolvedValue({});
    mocks.createIssueType.mockResolvedValue({});
    mocks.updateDocumentType.mockResolvedValue({});
    mocks.updateIssueType.mockResolvedValue({});
    mocks.deleteDocumentType.mockResolvedValue(undefined);
    mocks.deleteIssueType.mockResolvedValue(undefined);
  });

  test("loads and renders configuration with page gating props", async () => {
    await renderLoaded();

    expect(mocks.modulePageProps).toHaveBeenCalledWith({
      title: "Configurazione Riordino",
      description: "Gestione tipologie documento, tipologie issue e comuni gia presenti nel dominio Riordino.",
      breadcrumb: "Riordino",
      requiredSection: "riordino.config",
      requiredRoles: ["admin", "super_admin"],
    });
    expect(mocks.listDocumentTypes).toHaveBeenCalledWith("token-1");
    expect(mocks.listIssueTypes).toHaveBeenCalledWith("token-1");
    expect(mocks.listMunicipalities).toHaveBeenCalledWith("token-1");
    expect(screen.getByText("Comune B")).toBeInTheDocument();
    expect(screen.queryByText("Errore configurazione")).not.toBeInTheDocument();

    const activeDoc = rowOf("Documento base");
    expect(within(activeDoc).getByText("attiva")).toHaveClass("bg-emerald-50");
    expect(within(activeDoc).getByText(/Descrizione documento • ordine 3/)).toBeInTheDocument();
    expect(within(activeDoc).getByText(/^Aggiornata il /)).toBeInTheDocument();
    expect(within(activeDoc).getByRole("button", { name: "Disattiva" })).toBeEnabled();
    const inactiveDoc = rowOf("Documento spento");
    expect(within(inactiveDoc).getByText("disattiva")).toHaveClass("bg-gray-100");
    expect(within(inactiveDoc).getByText(/Nessuna descrizione • ordine 4/)).toBeInTheDocument();
    expect(within(inactiveDoc).getByRole("button", { name: "Attiva" })).toBeInTheDocument();

    const activeIssue = rowOf("Issue base");
    expect(within(activeIssue).getByText("Technical • severita default High • ordine 5")).toBeInTheDocument();
    expect(within(activeIssue).getByText("Descrizione issue")).toBeInTheDocument();
    expect(within(activeIssue).getByText("attiva")).toBeInTheDocument();
    const inactiveIssue = rowOf("Issue spenta");
    expect(within(inactiveIssue).getByText("Nessuna descrizione")).toBeInTheDocument();
    expect(within(inactiveIssue).getByText("disattiva")).toBeInTheDocument();
    expect(within(inactiveIssue).getByRole("button", { name: "Attiva" })).toBeInTheDocument();

    const selects = within(issueCard()).getAllByRole("combobox");
    expect(within(selects[0]).getAllByRole("option").map((option) => option.getAttribute("value"))).toEqual([
      "administrative",
      "technical",
      "cadastral",
      "documentary",
      "gis",
    ]);
    expect(within(selects[1]).getAllByRole("option").map((option) => option.getAttribute("value"))).toEqual([
      "low",
      "medium",
      "high",
      "blocking",
    ]);
  });

  test("shows load error message, fallback and empty municipalities", async () => {
    mocks.listIssueTypes.mockRejectedValueOnce(new Error("Errore rete"));
    render(<RiordinoConfigPage />);
    expect(await screen.findByText("Errore rete")).toBeInTheDocument();
    expect(screen.getByText("Errore configurazione")).toBeInTheDocument();
    expect(screen.getByText("Nessun comune disponibile.")).toBeInTheDocument();
  });

  test("uses fallback message on non-Error load failure", async () => {
    mocks.listMunicipalities.mockRejectedValueOnce("boom");
    render(<RiordinoConfigPage />);
    expect(await screen.findByText("Impossibile caricare la configurazione")).toBeInTheDocument();
  });

  test("does not load nor mutate without token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<RiordinoConfigPage />);
    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalled());
    const card = documentCard();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "X" } });
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "Y" } });
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia documento" }));
    const issues = issueCard();
    fireEvent.change(within(issues).getByPlaceholderText("Codice"), { target: { value: "X" } });
    fireEvent.change(within(issues).getByPlaceholderText("Etichetta"), { target: { value: "Y" } });
    fireEvent.click(within(issues).getByRole("button", { name: "Crea tipologia issue" }));
    expect(mocks.createDocumentType).not.toHaveBeenCalled();
    expect(mocks.createIssueType).not.toHaveBeenCalled();
    expect(mocks.listDocumentTypes).not.toHaveBeenCalled();
    expect(within(card).getByPlaceholderText("Codice")).toHaveValue("X");
  });

  test("creates a document type, resets the form and refreshes", async () => {
    await renderLoaded();
    const card = documentCard();
    const createButton = within(card).getByRole("button", { name: "Crea tipologia documento" });
    expect(createButton).toBeDisabled();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "NEW" } });
    expect(createButton).toBeDisabled();
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "Nuovo" } });
    fireEvent.change(within(card).getByPlaceholderText("Sort order"), { target: { value: "7" } });
    fireEvent.click(within(card).getByRole("checkbox"));

    const pending = deferred<object>();
    mocks.createDocumentType.mockReturnValueOnce(pending.promise);
    fireEvent.click(createButton);
    await waitFor(() => expect(createButton).toBeDisabled());
    expect(within(rowOf("Documento base")).getByRole("button", { name: "Elimina" })).toBeDisabled();
    pending.resolve({});
    await waitForRefresh(2);

    expect(mocks.createDocumentType).toHaveBeenCalledWith("token-1", {
      code: "NEW",
      label: "Nuovo",
      description: null,
      sort_order: 7,
      is_active: false,
    });
    await waitFor(() => expect(within(card).getByPlaceholderText("Codice")).toHaveValue(""));
    expect(within(card).getByPlaceholderText("Etichetta")).toHaveValue("");
    expect(within(card).getByPlaceholderText("Sort order")).toHaveValue(0);
    expect(within(card).getByRole("checkbox")).toBeChecked();
    expect(within(rowOf("Documento base")).getByRole("button", { name: "Elimina" })).toBeEnabled();
  });

  test("sends document description and coerces invalid sort order", async () => {
    await renderLoaded();
    const card = documentCard();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "C" } });
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "L" } });
    fireEvent.change(within(card).getByPlaceholderText("Descrizione"), { target: { value: "Desc" } });
    fireEvent.change(within(card).getByPlaceholderText("Sort order"), { target: { value: "" } });
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia documento" }));
    await waitForRefresh(2);
    expect(mocks.createDocumentType).toHaveBeenCalledWith("token-1", {
      code: "C",
      label: "L",
      description: "Desc",
      sort_order: 0,
      is_active: true,
    });
  });

  test("keeps the document form and shows errors when creation fails", async () => {
    await renderLoaded();
    const card = documentCard();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "C" } });
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "L" } });
    mocks.createDocumentType.mockRejectedValueOnce(new Error("Codice duplicato"));
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia documento" }));
    expect(await screen.findByText("Codice duplicato")).toBeInTheDocument();
    expect(within(card).getByPlaceholderText("Codice")).toHaveValue("C");
    expect(within(card).getByRole("button", { name: "Crea tipologia documento" })).toBeEnabled();

    mocks.createDocumentType.mockRejectedValueOnce("boom");
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia documento" }));
    expect(await screen.findByText("Impossibile creare la tipologia documento")).toBeInTheDocument();
    expect(screen.queryByText("Codice duplicato")).not.toBeInTheDocument();
    expect(mocks.listDocumentTypes).toHaveBeenCalledTimes(1);
  });

  test("resets the document form even when the refresh fails", async () => {
    await renderLoaded();
    const card = documentCard();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "C" } });
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "L" } });
    mocks.listIssueTypes.mockRejectedValueOnce(new Error("Refresh fallito"));
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia documento" }));
    expect(await screen.findByText("Refresh fallito")).toBeInTheDocument();
    expect(within(card).getByPlaceholderText("Codice")).toHaveValue("");
    expect(screen.getByText("Documento base")).toBeInTheDocument();
  });

  test("toggles and deletes document types", async () => {
    await renderLoaded();
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Disattiva" }));
    await waitForRefresh(2);
    expect(mocks.updateDocumentType).toHaveBeenCalledWith("token-1", "doc-1", { is_active: false });

    fireEvent.click(within(rowOf("Documento spento")).getByRole("button", { name: "Attiva" }));
    await waitForRefresh(3);
    expect(mocks.updateDocumentType).toHaveBeenLastCalledWith("token-1", "doc-2", { is_active: true });

    fireEvent.click(within(rowOf("Documento spento")).getByRole("button", { name: "Elimina" }));
    await waitForRefresh(4);
    expect(mocks.deleteDocumentType).toHaveBeenCalledWith("token-1", "doc-2");
  });

  test("reports document toggle and delete failures", async () => {
    await renderLoaded();
    mocks.updateDocumentType.mockRejectedValueOnce(new Error("Toggle KO"));
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("Toggle KO")).toBeInTheDocument();
    mocks.updateDocumentType.mockRejectedValueOnce(42);
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("Impossibile aggiornare la tipologia documento")).toBeInTheDocument();
    mocks.deleteDocumentType.mockRejectedValueOnce(new Error("Delete KO"));
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Delete KO")).toBeInTheDocument();
    mocks.deleteDocumentType.mockRejectedValueOnce(null);
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Impossibile eliminare la tipologia documento")).toBeInTheDocument();
    expect(mocks.listDocumentTypes).toHaveBeenCalledTimes(1);
  });

  test("creates an issue type, resets the form and refreshes", async () => {
    await renderLoaded();
    const card = issueCard();
    const createButton = within(card).getByRole("button", { name: "Crea tipologia issue" });
    expect(createButton).toBeDisabled();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "I1" } });
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "Issue nuova" } });
    const [category, severity] = within(card).getAllByRole("combobox");
    expect(category).toHaveValue("documentary");
    expect(severity).toHaveValue("medium");
    fireEvent.change(category, { target: { value: "gis" } });
    fireEvent.change(severity, { target: { value: "blocking" } });
    fireEvent.change(within(card).getByPlaceholderText("Descrizione"), { target: { value: "Dettaglio" } });
    fireEvent.change(within(card).getByPlaceholderText("Sort order"), { target: { value: "abc" } });
    fireEvent.change(within(card).getByPlaceholderText("Sort order"), { target: { value: "9" } });
    fireEvent.click(within(card).getByRole("checkbox"));

    const pending = deferred<object>();
    mocks.createIssueType.mockReturnValueOnce(pending.promise);
    fireEvent.click(createButton);
    await waitFor(() => expect(createButton).toBeDisabled());
    pending.resolve({});
    await waitForRefresh(2);

    expect(mocks.createIssueType).toHaveBeenCalledWith("token-1", {
      code: "I1",
      label: "Issue nuova",
      category: "gis",
      default_severity: "blocking",
      description: "Dettaglio",
      sort_order: 9,
      is_active: false,
    });
    await waitFor(() => expect(within(card).getByPlaceholderText("Codice")).toHaveValue(""));
    expect(category).toHaveValue("documentary");
    expect(severity).toHaveValue("medium");
    expect(within(card).getByPlaceholderText("Descrizione")).toHaveValue("");
    expect(within(card).getByPlaceholderText("Sort order")).toHaveValue(0);
    expect(within(card).getByRole("checkbox")).toBeChecked();
  });

  test("sends null issue description and reports issue creation failures", async () => {
    await renderLoaded();
    const card = issueCard();
    fireEvent.change(within(card).getByPlaceholderText("Codice"), { target: { value: "I" } });
    fireEvent.change(within(card).getByPlaceholderText("Etichetta"), { target: { value: "L" } });
    mocks.createIssueType.mockRejectedValueOnce(new Error("Issue KO"));
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia issue" }));
    expect(await screen.findByText("Issue KO")).toBeInTheDocument();
    expect(mocks.createIssueType).toHaveBeenCalledWith("token-1", {
      code: "I",
      label: "L",
      category: "documentary",
      default_severity: "medium",
      description: null,
      sort_order: 0,
      is_active: true,
    });
    expect(within(card).getByPlaceholderText("Codice")).toHaveValue("I");
    mocks.createIssueType.mockRejectedValueOnce(undefined);
    fireEvent.click(within(card).getByRole("button", { name: "Crea tipologia issue" }));
    expect(await screen.findByText("Impossibile creare la tipologia issue")).toBeInTheDocument();
    expect(mocks.listIssueTypes).toHaveBeenCalledTimes(1);
  });

  test("toggles and deletes issue types and reports failures", async () => {
    await renderLoaded();
    fireEvent.click(within(rowOf("Issue base")).getByRole("button", { name: "Disattiva" }));
    await waitForRefresh(2);
    expect(mocks.updateIssueType).toHaveBeenCalledWith("token-1", "issue-1", { is_active: false });
    fireEvent.click(within(rowOf("Issue spenta")).getByRole("button", { name: "Attiva" }));
    await waitForRefresh(3);
    expect(mocks.updateIssueType).toHaveBeenLastCalledWith("token-1", "issue-2", { is_active: true });
    fireEvent.click(within(rowOf("Issue spenta")).getByRole("button", { name: "Elimina" }));
    await waitForRefresh(4);
    expect(mocks.deleteIssueType).toHaveBeenCalledWith("token-1", "issue-2");

    mocks.updateIssueType.mockRejectedValueOnce(new Error("Issue toggle KO"));
    fireEvent.click(within(rowOf("Issue base")).getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("Issue toggle KO")).toBeInTheDocument();
    mocks.updateIssueType.mockRejectedValueOnce("x");
    fireEvent.click(within(rowOf("Issue base")).getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("Impossibile aggiornare la tipologia issue")).toBeInTheDocument();
    mocks.deleteIssueType.mockRejectedValueOnce(new Error("Issue delete KO"));
    fireEvent.click(within(rowOf("Issue base")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Issue delete KO")).toBeInTheDocument();
    mocks.deleteIssueType.mockRejectedValueOnce("y");
    fireEvent.click(within(rowOf("Issue base")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Impossibile eliminare la tipologia issue")).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf("Issue base")).getByRole("button", { name: "Elimina" })).toBeEnabled());
    expect(mocks.listIssueTypes).toHaveBeenCalledTimes(4);
  });

  test("clears a previous error after a successful mutation", async () => {
    await renderLoaded();
    mocks.deleteDocumentType.mockRejectedValueOnce(new Error("Delete KO"));
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Delete KO")).toBeInTheDocument();
    fireEvent.click(within(rowOf("Documento base")).getByRole("button", { name: "Elimina" }));
    await waitForRefresh(2);
    await waitFor(() => expect(screen.queryByText("Errore configurazione")).not.toBeInTheDocument());
  });
});
