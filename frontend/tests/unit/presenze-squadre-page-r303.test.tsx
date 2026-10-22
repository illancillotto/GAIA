import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeSquadrePage from "@/app/presenze/squadre/page";
import type {
  ApplicationUser,
  GatePresenzeTeam,
  GatePresenzeTeamMembership,
  GatePresenzeTeamSupervisor,
  PresenzeCollaborator,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  createGatePresenzeTeam: vi.fn(),
  createGatePresenzeTeamMembership: vi.fn(),
  createGatePresenzeTeamSupervisor: vi.fn(),
  listAllPresenzeCollaborators: vi.fn(),
  listGatePresenzeTeams: vi.fn(),
  listPresenzeApplicationUsers: vi.fn(),
  updateGatePresenzeTeam: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  createGatePresenzeTeam: mocks.createGatePresenzeTeam,
  createGatePresenzeTeamMembership: mocks.createGatePresenzeTeamMembership,
  createGatePresenzeTeamSupervisor: mocks.createGatePresenzeTeamSupervisor,
  listAllPresenzeCollaborators: mocks.listAllPresenzeCollaborators,
  listGatePresenzeTeams: mocks.listGatePresenzeTeams,
  listPresenzeApplicationUsers: mocks.listPresenzeApplicationUsers,
  updateGatePresenzeTeam: mocks.updateGatePresenzeTeam,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

function membership(overrides: Partial<GatePresenzeTeamMembership>): GatePresenzeTeamMembership {
  return {
    id: "m1",
    team_id: "t1",
    collaborator_id: "c1",
    valid_from: null,
    valid_to: null,
    role: "member",
    source_channel: "gaia_web",
    created_by_user_id: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    collaborator_name: "Mario Rossi",
    employee_code: "E001",
    ...overrides,
  };
}

function supervisor(overrides: Partial<GatePresenzeTeamSupervisor>): GatePresenzeTeamSupervisor {
  return {
    id: "s1",
    team_id: "t1",
    application_user_id: 10,
    permission_scope: "validate",
    valid_from: null,
    valid_to: null,
    source_channel: "gaia_web",
    assigned_by_user_id: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    user_label: "Utente Dieci",
    username: "u10",
    ...overrides,
  };
}

function team(overrides: Partial<GatePresenzeTeam>): GatePresenzeTeam {
  return {
    id: "t1",
    name: "Squadra Nord",
    code: "NORD",
    personnel_area: "AGRARIO",
    active: true,
    created_from_channel: "gaia_web",
    created_by_user_id: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    memberships: [],
    supervisors: [],
    ...overrides,
  };
}

function collaborator(overrides: Partial<PresenzeCollaborator>): PresenzeCollaborator {
  return {
    id: "c1",
    owner_user_id: null,
    application_user_id: null,
    kint: null,
    kkint: null,
    employee_code: "E001",
    company_code: null,
    company_label: null,
    name: "Mario Rossi",
    birth_date: null,
    contract_kind: "operaio",
    operai_group: null,
    standard_daily_minutes: null,
    is_active: true,
    last_seen_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function user(overrides: Partial<ApplicationUser>): ApplicationUser {
  return {
    id: 10,
    username: "u10",
    email: "u10@example.test",
    full_name: "Utente Dieci",
    office_location: null,
    phone_extension: null,
    role: "viewer",
    is_active: true,
    module_accessi: false,
    module_rete: false,
    module_inventario: false,
    module_catasto: false,
    module_utenze: false,
    module_operazioni: false,
    module_riordino: false,
    module_gis: false,
    module_ruolo: false,
    module_presenze: true,
    enabled_modules: ["presenze"],
    created_at: "2026-01-01T00:00:00Z",
    last_login_at: null,
    last_login_ip: null,
    login_count: 0,
    gate_mobile_console: null,
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const teamsFixture: GatePresenzeTeam[] = [
  team({
    id: "t1",
    memberships: [
      membership({ id: "m1" }),
      membership({ id: "m2", collaborator_id: "c-raw", collaborator_name: null, employee_code: null, role: "lead" }),
    ],
    supervisors: [
      supervisor({ id: "s1" }),
      supervisor({ id: "s2", user_label: null, username: "solo-username" }),
      supervisor({ id: "s3", user_label: null, username: null, application_user_id: 77 }),
    ],
  }),
  team({ id: "t2", name: "Squadra Sud", code: null, active: false, personnel_area: "IMPIANTI" }),
];

const collaboratorsFixture: PresenzeCollaborator[] = [
  collaborator({ id: "c1", name: "Mario Rossi", employee_code: "E001", application_user_id: 10 }),
  collaborator({ id: "c2", name: "Luca Bianchi", employee_code: "E002", application_user_id: 11 }),
  collaborator({ id: "c3", name: "Anna Verdi", employee_code: "E003", application_user_id: 99, contract_kind: null }),
  collaborator({ id: "c4", name: "Paolo Neri", employee_code: "E004" }),
  collaborator({ id: "c5", name: "Sara Gialli", employee_code: "E005" }),
  collaborator({ id: "c6", name: "Gino Blu", employee_code: "E006" }),
  collaborator({ id: "c7", name: "Elena Viola", employee_code: "E007" }),
  collaborator({ id: "", name: "Senza Id", employee_code: "E008" }),
];

const usersFixture: ApplicationUser[] = [
  user({ id: 10, full_name: "Utente Dieci", username: "u10" }),
  user({ id: 11, full_name: null, username: "luca.b" }),
];

async function renderLoaded() {
  render(<PresenzeSquadrePage />);
  // The three independent loads resolve together via Promise.all: wait for all of them.
  await waitFor(() => expect(screen.getByText("Squadra selezionata")).toBeInTheDocument());
  await waitFor(() => expect(screen.getByText("Persone").previousSibling).toHaveTextContent("8"));
  await waitFor(() => expect(screen.getByText("Abilitati").previousSibling).toHaveTextContent("3"));
  expect(mocks.listGatePresenzeTeams).toHaveBeenCalledTimes(1);
  expect(mocks.listAllPresenzeCollaborators).toHaveBeenCalledTimes(1);
  expect(mocks.listPresenzeApplicationUsers).toHaveBeenCalledTimes(1);
}

function collaboratorPanel() {
  return screen.getByRole("heading", { name: "Aggiungi collaboratore" }).closest("div.rounded-\\[1\\.75rem\\]") as HTMLElement;
}

function supervisorPanel() {
  return screen.getByRole("heading", { name: "Assegna responsabile" }).closest("div.rounded-\\[1\\.75rem\\]") as HTMLElement;
}

describe("Presenze squadre page (R303 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.listGatePresenzeTeams.mockResolvedValue(teamsFixture);
    mocks.listAllPresenzeCollaborators.mockResolvedValue(collaboratorsFixture);
    mocks.listPresenzeApplicationUsers.mockResolvedValue(usersFixture);
  });

  test("without token nothing is loaded and the empty state is shown", () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<PresenzeSquadrePage />);
    expect(mocks.listGatePresenzeTeams).not.toHaveBeenCalled();
    expect(screen.getByText("Crea una squadra per iniziare ad assegnare collaboratori e responsabili.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna squadra trovata.")).toBeInTheDocument();
  });

  test("load error uses the Error message", async () => {
    mocks.listGatePresenzeTeams.mockRejectedValue(new Error("teams down"));
    render(<PresenzeSquadrePage />);
    expect(await screen.findByText("teams down")).toBeInTheDocument();
  });

  test("load error with non-Error falls back to the default message", async () => {
    mocks.listAllPresenzeCollaborators.mockRejectedValue("boom");
    render(<PresenzeSquadrePage />);
    expect(await screen.findByText("Errore caricamento squadre Presenze")).toBeInTheDocument();
  });

  test("empty team list keeps the empty selection", async () => {
    mocks.listGatePresenzeTeams.mockResolvedValue([]);
    render(<PresenzeSquadrePage />);
    await waitFor(() => expect(screen.getByText("Abilitati").previousSibling).toHaveTextContent("3"));
    expect(screen.getByText("Persone").previousSibling).toHaveTextContent("8");
    expect(screen.getByText("Crea una squadra per iniziare ad assegnare collaboratori e responsabili.")).toBeInTheDocument();
  });

  test("renders loaded teams, details, candidate lists and identity labels", async () => {
    await renderLoaded();
    expect(screen.getByText("Squadre").previousSibling).toHaveTextContent("2");

    const teamButtons = screen.getAllByRole("button", { name: /Squadra (Nord|Sud)/ });
    expect(teamButtons[0]).toHaveClass("border-emerald-400");
    expect(teamButtons[1]).toHaveClass("border-slate-200");
    expect(teamButtons[0]).toHaveTextContent("NORD · Attiva");
    expect(teamButtons[0]).toHaveTextContent("2 collaboratori · 3 responsabili");
    expect(teamButtons[1]).toHaveTextContent("Senza codice · Disattiva");

    expect(screen.getByText("Codice NORD · Area AGRARIO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disattiva" })).toBeInTheDocument();

    expect(screen.getByText("Mario Rossi", { selector: "span.font-medium" })).toBeInTheDocument();
    expect(screen.getByText("c-raw")).toBeInTheDocument();
    expect(screen.getByText("Matricola n/d · ruolo lead")).toBeInTheDocument();
    expect(screen.getByText("Matricola E001 · ruolo member")).toBeInTheDocument();
    expect(screen.getByText("Utente Dieci", { selector: "span.font-medium" })).toBeInTheDocument();
    expect(screen.getByText("solo-username")).toBeInTheDocument();
    expect(screen.getByText("77")).toBeInTheDocument();
    expect(screen.getAllByText("Permesso validate")).toHaveLength(3);

    const collabs = within(collaboratorPanel());
    expect(collabs.getByText("8", { selector: "span.rounded-full" })).toBeInTheDocument();
    expect(collabs.getAllByRole("button")).toHaveLength(6);
    expect(collabs.getByText("Matricola E003 · contratto n/d")).toBeInTheDocument();
    expect(collabs.getByText("Matricola E001 · operaio")).toBeInTheDocument();
    expect(collabs.getByText("Mostrati i primi 6. Raffina la ricerca per altri risultati.")).toBeInTheDocument();

    const supervisors = within(supervisorPanel());
    expect(supervisors.getAllByRole("button")).toHaveLength(6);
    expect(supervisors.getByText("Matricola E001 · Utente Dieci")).toBeInTheDocument();
    expect(supervisors.getByText("Matricola E002 · luca.b")).toBeInTheDocument();
    expect(supervisors.getByText("Matricola E003 · profilo utente mancante")).toBeInTheDocument();
    expect(supervisors.getAllByText("Assegna")).toHaveLength(3);
    expect(supervisors.getAllByText("Assegna")[0]).toHaveClass("bg-emerald-700");
    expect(supervisors.getAllByText("Da collegare")[0]).toHaveClass("bg-amber-100");
    expect(supervisors.getByText("Mostrati i primi 6. Raffina la ricerca per altri risultati.")).toBeInTheDocument();
  });

  test("selecting another team shows its empty assignment lists and Riattiva", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Squadra Sud/ }));
    expect(screen.getByText("Codice n/d · Area IMPIANTI")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Riattiva" })).toBeInTheDocument();
    expect(screen.getByText("Nessun collaboratore assegnato.")).toBeInTheDocument();
    expect(screen.getByText("Nessun responsabile assegnato.")).toBeInTheDocument();
  });

  test("team, collaborator and supervisor searches filter results", async () => {
    await renderLoaded();
    const teamSearch = screen.getByLabelText("Cerca squadra");
    fireEvent.change(teamSearch, { target: { value: "  SUD " } });
    expect(screen.queryByRole("button", { name: /Squadra Nord/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Squadra Sud/ })).toBeInTheDocument();
    fireEvent.change(teamSearch, { target: { value: "nord" } });
    expect(screen.getByRole("button", { name: /Squadra Nord/ })).toBeInTheDocument();
    fireEvent.change(teamSearch, { target: { value: "zzz" } });
    expect(screen.getByText("Nessuna squadra trovata.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "X" }));
    expect(teamSearch).toHaveValue("");
    expect(screen.queryByRole("button", { name: "X" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Squadra (Nord|Sud)/ })).toHaveLength(2);

    const collaboratorSearch = screen.getByPlaceholderText("Cerca collaboratore o matricola");
    fireEvent.change(collaboratorSearch, { target: { value: "e00" } });
    expect(within(collaboratorPanel()).getAllByRole("button")).toHaveLength(8);
    expect(within(collaboratorPanel()).queryByText(/Mostrati i primi/)).not.toBeInTheDocument();
    fireEvent.change(collaboratorSearch, { target: { value: "verdi" } });
    expect(within(collaboratorPanel()).getAllByRole("button")).toHaveLength(1);
    fireEvent.change(collaboratorSearch, { target: { value: "nessuno" } });
    expect(screen.getByText("Nessun collaboratore trovato.")).toBeInTheDocument();

    const supervisorSearch = screen.getByPlaceholderText("Cerca responsabile, matricola o utente");
    fireEvent.change(supervisorSearch, { target: { value: "LUCA.B" } });
    expect(within(supervisorPanel()).getAllByRole("button")).toHaveLength(1);
    expect(within(supervisorPanel()).getByText("1", { selector: "span.rounded-full" })).toBeInTheDocument();
    fireEvent.change(supervisorSearch, { target: { value: "e00" } });
    expect(within(supervisorPanel()).getAllByRole("button")).toHaveLength(8);
    fireEvent.change(supervisorSearch, { target: { value: "nessuno" } });
    expect(screen.getByText("Nessun responsabile trovato.")).toBeInTheDocument();
  });

  test("create team validates name, sends payload and appends the created team", async () => {
    const created = team({ id: "t3", name: "Squadra Est", code: null, personnel_area: "CATASTO" });
    mocks.createGatePresenzeTeam.mockResolvedValue(created);
    await renderLoaded();

    fireEvent.change(screen.getByPlaceholderText("Es. Squadra Nord"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Crea squadra" }));
    expect(await screen.findByText("Inserisci un nome squadra.")).toBeInTheDocument();
    expect(mocks.createGatePresenzeTeam).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("Es. Squadra Nord"), { target: { value: " Squadra Est " } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "CATASTO" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea squadra" }));
    expect(await screen.findByText("Squadra creata.")).toBeInTheDocument();
    expect(mocks.createGatePresenzeTeam).toHaveBeenCalledWith("token", {
      name: "Squadra Est",
      code: null,
      personnel_area: "CATASTO",
      active: true,
    });
    expect(screen.queryByText("Inserisci un nome squadra.")).not.toBeInTheDocument();
    expect(screen.getByText("Codice n/d · Area CATASTO")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Es. Squadra Nord")).toHaveValue("");
    expect(screen.getByRole("combobox")).toHaveValue("AGRARIO");
    expect(screen.getByText("Squadre").previousSibling).toHaveTextContent("3");
  });

  test("create team sends trimmed code and reports errors", async () => {
    mocks.createGatePresenzeTeam.mockRejectedValueOnce(new Error("codice duplicato")).mockRejectedValueOnce("x");
    await renderLoaded();
    fireEvent.change(screen.getByPlaceholderText("Es. Squadra Nord"), { target: { value: "Nuova" } });
    fireEvent.change(screen.getByPlaceholderText("NORD"), { target: { value: " NEW " } });
    fireEvent.click(screen.getByRole("button", { name: "Crea squadra" }));
    expect(await screen.findByText("codice duplicato")).toBeInTheDocument();
    expect(mocks.createGatePresenzeTeam).toHaveBeenCalledWith("token", {
      name: "Nuova",
      code: "NEW",
      personnel_area: "AGRARIO",
      active: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "Crea squadra" }));
    expect(await screen.findByText("Errore creazione squadra.")).toBeInTheDocument();
  });

  test("handlers do nothing when the token disappears", async () => {
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.change(screen.getByPlaceholderText("Es. Squadra Nord"), { target: { value: "Nuova" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea squadra" }));
    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));
    fireEvent.click(within(collaboratorPanel()).getAllByRole("button")[0]);
    fireEvent.click(within(supervisorPanel()).getAllByRole("button")[0]);
    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(5));
    expect(mocks.createGatePresenzeTeam).not.toHaveBeenCalled();
    expect(mocks.updateGatePresenzeTeam).not.toHaveBeenCalled();
    expect(mocks.createGatePresenzeTeamMembership).not.toHaveBeenCalled();
    expect(mocks.createGatePresenzeTeamSupervisor).not.toHaveBeenCalled();
  });

  test("toggle active replaces only the updated team and reports both outcomes", async () => {
    mocks.updateGatePresenzeTeam
      .mockResolvedValueOnce({ ...teamsFixture[0], active: false })
      .mockResolvedValueOnce({ ...teamsFixture[0], active: true });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("Squadra disattivata.")).toBeInTheDocument();
    expect(mocks.updateGatePresenzeTeam).toHaveBeenCalledWith("token", "t1", { active: false });
    expect(screen.getByRole("button", { name: /Squadra Nord/ })).toHaveTextContent("NORD · Disattiva");
    expect(screen.getByRole("button", { name: /Squadra Sud/ })).toHaveTextContent("Senza codice · Disattiva");
    fireEvent.click(screen.getByRole("button", { name: "Riattiva" }));
    expect(await screen.findByText("Squadra riattivata.")).toBeInTheDocument();
    expect(mocks.updateGatePresenzeTeam).toHaveBeenLastCalledWith("token", "t1", { active: true });
  });

  test("toggle active errors use the Error message or the fallback", async () => {
    mocks.updateGatePresenzeTeam.mockRejectedValueOnce(new Error("update ko")).mockRejectedValueOnce(42);
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("update ko")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));
    expect(await screen.findByText("Errore aggiornamento squadra.")).toBeInTheDocument();
  });

  test("add membership posts, refreshes teams and reports errors", async () => {
    const refreshed = [team({ id: "t1", memberships: [membership({ id: "m9", collaborator_name: "Luca Bianchi", employee_code: "E002" })] }), teamsFixture[1]];
    mocks.createGatePresenzeTeamMembership
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("membership ko"))
      .mockRejectedValueOnce(null);
    await renderLoaded();
    mocks.listGatePresenzeTeams.mockResolvedValue(refreshed);

    fireEvent.change(screen.getByPlaceholderText("Cerca collaboratore o matricola"), { target: { value: "e00" } });
    fireEvent.click(within(collaboratorPanel()).getByRole("button", { name: /Senza Id/ }));
    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(2));
    expect(mocks.createGatePresenzeTeamMembership).not.toHaveBeenCalled();

    fireEvent.click(within(collaboratorPanel()).getByRole("button", { name: /Luca Bianchi/ }));
    expect(await screen.findByText("Collaboratore aggiunto alla squadra.")).toBeInTheDocument();
    expect(mocks.createGatePresenzeTeamMembership).toHaveBeenCalledWith("token", "t1", { collaborator_id: "c2", role: "member" });
    expect(mocks.listGatePresenzeTeams).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Matricola E002 · ruolo member")).toBeInTheDocument();

    fireEvent.click(within(collaboratorPanel()).getByRole("button", { name: /Mario Rossi/ }));
    expect(await screen.findByText("membership ko")).toBeInTheDocument();
    fireEvent.click(within(collaboratorPanel()).getByRole("button", { name: /Mario Rossi/ }));
    expect(await screen.findByText("Errore aggiunta collaboratore.")).toBeInTheDocument();
  });

  test("add supervisor requires a canonical application user link", async () => {
    await renderLoaded();
    fireEvent.change(screen.getByPlaceholderText("Cerca responsabile, matricola o utente"), { target: { value: "e00" } });
    fireEvent.click(within(supervisorPanel()).getByRole("button", { name: /Paolo Neri/ }));
    expect(
      await screen.findByText("Il collaboratore selezionato non e collegato a un utente GAIA/GATE. Collega prima il profilo utente."),
    ).toBeInTheDocument();
    fireEvent.click(within(supervisorPanel()).getByRole("button", { name: /Senza Id/ }));
    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(3));
    expect(mocks.createGatePresenzeTeamSupervisor).not.toHaveBeenCalled();
  });

  test("add supervisor posts the linked application user id and reports errors", async () => {
    const refreshed = [team({ id: "t1", supervisors: [supervisor({ id: "s9", user_label: "Nuovo Resp" })] }), teamsFixture[1]];
    mocks.createGatePresenzeTeamSupervisor
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("supervisor ko"))
      .mockRejectedValueOnce(undefined);
    await renderLoaded();
    mocks.listGatePresenzeTeams.mockResolvedValue(refreshed);

    fireEvent.click(within(supervisorPanel()).getByRole("button", { name: /Anna Verdi/ }));
    expect(await screen.findByText("Responsabile assegnato alla squadra.")).toBeInTheDocument();
    expect(mocks.createGatePresenzeTeamSupervisor).toHaveBeenCalledWith("token", "t1", {
      application_user_id: 99,
      permission_scope: "validate",
    });
    expect(mocks.listGatePresenzeTeams).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Nuovo Resp")).toBeInTheDocument();

    fireEvent.click(within(supervisorPanel()).getByRole("button", { name: /Mario Rossi/ }));
    expect(await screen.findByText("supervisor ko")).toBeInTheDocument();
    expect(screen.queryByText("Responsabile assegnato alla squadra.")).toBeInTheDocument();
    fireEvent.click(within(supervisorPanel()).getByRole("button", { name: /Mario Rossi/ }));
    expect(await screen.findByText("Errore assegnazione responsabile.")).toBeInTheDocument();
  });
});
