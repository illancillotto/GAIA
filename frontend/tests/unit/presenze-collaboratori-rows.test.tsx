import { act, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeCollaboratoriPage, { type CollaboratorRow } from "@/app/presenze/collaboratori/page";
import {
  useCollaboratorFilteredRows,
  useCollaboratorMappingSuggestions,
  usePresenzeCollaboratoriState,
  type CollaboratorRows,
  type PresenzeCollaboratoriState,
} from "@/components/presenze/collaboratori/use-presenze-collaboratori";
import type { ApplicationUser, PresenzeCollaborator } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  listAllApplicationUsers: vi.fn(),
  listAllPresenzeCollaborators: vi.fn(),
  listPresenzeDailyRecords: vi.fn(),
  mapPresenzeCollaboratorApplicationUser: vi.fn(),
  updatePresenzeCollaboratorContractProfile: vi.fn(),
  tableData: [] as CollaboratorRow[][],
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.getCurrentUser,
  listAllApplicationUsers: mocks.listAllApplicationUsers,
  listAllPresenzeCollaborators: mocks.listAllPresenzeCollaborators,
  listPresenzeDailyRecords: mocks.listPresenzeDailyRecords,
  mapPresenzeCollaboratorApplicationUser: mocks.mapPresenzeCollaboratorApplicationUser,
  updatePresenzeCollaboratorContractProfile: mocks.updatePresenzeCollaboratorContractProfile,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/table/data-table", () => ({
  DataTable: ({ data }: { data: CollaboratorRow[] }) => {
    mocks.tableData.push(data);
    return null;
  },
}));

function collaborator(overrides: Record<string, unknown>) {
  return {
    id: "collab",
    application_user_id: null,
    kint: null,
    kkint: null,
    employee_code: "0000",
    company_code: "53",
    company_label: "53 - CBO",
    name: "NOME",
    birth_date: null,
    contract_kind: null,
    operai_group: null,
    standard_daily_minutes: 420,
    is_active: true,
    last_seen_at: null,
    created_at: "2026-05-29T09:00:00Z",
    updated_at: "2026-05-29T09:00:00Z",
    ...overrides,
  };
}

function user(id: number, username: string, fullName: string | null) {
  return {
    id,
    username,
    email: `${username}@example.local`,
    full_name: fullName,
    role: "viewer",
    is_active: true,
    enabled_modules: ["presenze"],
  };
}

function dailyRecord(collaboratorId: string, minutes: Record<string, number | null>) {
  return {
    id: `${collaboratorId}-${Object.values(minutes).join("-")}`,
    collaborator_id: collaboratorId,
    work_date: "2026-05-04",
    ordinary_minutes: null,
    effective_extra_minutes: null,
    effective_straordinario_minutes: null,
    straordinario_minutes: null,
    effective_mpe_minutes: null,
    mpe_minutes: null,
    ...minutes,
  };
}

const COLLABORATORS = [
  collaborator({
    id: "collab-rossi",
    application_user_id: 7,
    kint: "K-1",
    kkint: "KK-1",
    employee_code: "1001",
    name: "ROSSI MARIO",
    birth_date: "1980-01-02",
    contract_kind: "operaio",
    operai_group: "agrario",
    last_seen_at: "2026-05-30T08:00:00Z",
  }),
  collaborator({
    id: "collab-verdi",
    application_user_id: 99,
    kkint: "KK-2",
    employee_code: "1002",
    name: "VERDI ANNA",
    contract_kind: "impiegato",
    is_active: false,
  }),
  collaborator({
    id: "collab-bianchi",
    employee_code: "1003",
    name: "BIANCHI LUCA",
    contract_kind: "operaio",
    operai_group: "catasto_magazzino",
  }),
];

const USERS = [user(7, "mrossi", "Mario Rossi"), user(8, "luca.bianchi", "   ")];

const RECORDS = [
  dailyRecord("collab-rossi", { ordinary_minutes: 120, effective_extra_minutes: 30, straordinario_minutes: 500 }),
  dailyRecord("collab-rossi", { effective_straordinario_minutes: 15, straordinario_minutes: 99, mpe_minutes: 10 }),
  dailyRecord("collab-verdi", { ordinary_minutes: 60, straordinario_minutes: 20, effective_mpe_minutes: 5, mpe_minutes: 40 }),
  dailyRecord("collab-verdi", {}),
];

const BASE_ROWS: Record<string, Omit<CollaboratorRow, "mappedUser" | "suggestedUserId" | "suggestedUserLabel" | "suggestionConfidence">> = {
  "collab-rossi": {
    id: "collab-rossi",
    employeeCode: "1001",
    internalCode: "K-1",
    name: "ROSSI MARIO",
    birthDate: "1980-01-02",
    contractKind: "operaio",
    contractSummary: "Operaio agrario",
    operaiGroupCode: "agrario",
    operaiGroup: "Agrario",
    lastSeen: "2026-05-30T08:00:00Z",
    active: true,
    dailyRows: 2,
    ordinaryHours: "2.0 h",
    extraHours: "0.9 h",
    mapped: true,
  },
  "collab-verdi": {
    id: "collab-verdi",
    employeeCode: "1002",
    internalCode: "KK-2",
    name: "VERDI ANNA",
    birthDate: "—",
    contractKind: "impiegato",
    contractSummary: "Impiegato",
    operaiGroupCode: null,
    operaiGroup: "—",
    lastSeen: "—",
    active: false,
    dailyRows: 2,
    ordinaryHours: "1.0 h",
    extraHours: "0.4 h",
    mapped: true,
  },
  "collab-bianchi": {
    id: "collab-bianchi",
    employeeCode: "1003",
    internalCode: "—",
    name: "BIANCHI LUCA",
    birthDate: "—",
    contractKind: "operaio",
    contractSummary: "Operaio catasto / magazzino",
    operaiGroupCode: "catasto_magazzino",
    operaiGroup: "Catasto / magazzino",
    lastSeen: "—",
    active: true,
    dailyRows: 0,
    ordinaryHours: "0.0 h",
    extraHours: "0.0 h",
    mapped: false,
  },
};

const ROW_CASES: Array<{
  scenario: string;
  role: string;
  id: string;
  mappedUser: string;
  suggestedUserId: number | null;
  suggestedUserLabel: string;
  suggestionConfidence: CollaboratorRow["suggestionConfidence"];
}> = [
  {
    scenario: "admin, mapped to a known user with a full name suggestion",
    role: "admin",
    id: "collab-rossi",
    mappedUser: "mrossi",
    suggestedUserId: 7,
    suggestedUserLabel: "Mario Rossi · mrossi@example.local",
    suggestionConfidence: "medium",
  },
  {
    scenario: "admin, mapped to a user missing from the user list",
    role: "admin",
    id: "collab-verdi",
    mappedUser: "#99",
    suggestedUserId: null,
    suggestedUserLabel: "Nessun suggerimento",
    suggestionConfidence: "none",
  },
  {
    scenario: "admin, unmapped with a blank full name suggestion",
    role: "admin",
    id: "collab-bianchi",
    mappedUser: "—",
    suggestedUserId: 8,
    suggestedUserLabel: "luca.bianchi · luca.bianchi@example.local",
    suggestionConfidence: "high",
  },
  {
    scenario: "viewer without users, mapped collaborator falls back to the id",
    role: "viewer",
    id: "collab-rossi",
    mappedUser: "#7",
    suggestedUserId: null,
    suggestedUserLabel: "Nessun suggerimento",
    suggestionConfidence: "none",
  },
  {
    scenario: "viewer without users, unmapped collaborator",
    role: "viewer",
    id: "collab-bianchi",
    mappedUser: "—",
    suggestedUserId: null,
    suggestedUserLabel: "Nessun suggerimento",
    suggestionConfidence: "none",
  },
];

async function renderedRows(role: string): Promise<CollaboratorRow[]> {
  mocks.getCurrentUser.mockResolvedValue({ id: 1, username: "session", email: "session@example.local", role, is_active: true });
  render(<PresenzeCollaboratoriPage />);
  await waitFor(() => {
    expect(mocks.tableData.at(-1)).toHaveLength(COLLABORATORS.length);
  });
  return mocks.tableData.at(-1)!;
}

describe("PresenzeCollaboratoriPage rows", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tableData.length = 0;
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.listAllPresenzeCollaborators.mockResolvedValue(COLLABORATORS);
    mocks.listPresenzeDailyRecords.mockResolvedValue({ items: RECORDS, total: RECORDS.length, page: 1, page_size: 200 });
    mocks.listAllApplicationUsers.mockResolvedValue(USERS);
  });

  test.each(ROW_CASES)("builds the row for $scenario", async ({ role, id, mappedUser, suggestedUserId, suggestedUserLabel, suggestionConfidence }) => {
    const rows = await renderedRows(role);

    expect(rows.find((row) => row.id === id)).toEqual({
      ...BASE_ROWS[id],
      mappedUser,
      suggestedUserId,
      suggestedUserLabel,
      suggestionConfidence,
    });
  });

  test.each(["admin", "viewer"])("keeps the collaborator order for %s", async (role) => {
    const rows = await renderedRows(role);

    expect(rows.map((row) => row.id)).toEqual(["collab-rossi", "collab-verdi", "collab-bianchi"]);
  });

  test.each([
    { filter: "all", ids: ["collab-rossi", "collab-verdi", "collab-bianchi"] },
    { filter: "mapped", ids: ["collab-rossi", "collab-verdi"] },
    { filter: "unmapped", ids: ["collab-bianchi"] },
  ])("filters the rows with mapping status $filter", async ({ filter, ids }) => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, username: "session", email: "session@example.local", role: "admin", is_active: true });
    const { getByLabelText } = render(<PresenzeCollaboratoriPage />);
    await waitFor(() => {
      expect(mocks.tableData.at(-1)).toHaveLength(COLLABORATORS.length);
    });

    fireEvent.change(getByLabelText("Stato mapping"), { target: { value: filter } });

    await waitFor(() => {
      expect(mocks.tableData.at(-1)?.map((row) => row.id)).toEqual(ids);
    });
  });
});

describe("useCollaboratorMappingSuggestions preselection", () => {
  const SELECTION = { "collab-precedente": "7" };

  function renderSuggestions() {
    return renderHook(() => {
      const state = usePresenzeCollaboratoriState();
      useCollaboratorMappingSuggestions(state);
      return state;
    });
  }

  test.each([
    { scenario: "no collaborators", collaborators: [], users: USERS },
    { scenario: "no users", collaborators: COLLABORATORS, users: [] },
  ])("keeps the selection object with $scenario", ({ collaborators, users }) => {
    const { result } = renderSuggestions();

    act(() => result.current.setSelectedMappings(SELECTION));
    act(() => {
      result.current.setCollaborators(collaborators as unknown as PresenzeCollaborator[]);
      result.current.setUsers(users as unknown as ApplicationUser[]);
    });

    expect(result.current.selectedMappings).toBe(SELECTION);
  });

  test("preselects only the unmapped collaborator with a suggestion", () => {
    const { result } = renderSuggestions();

    act(() => {
      result.current.setCollaborators(COLLABORATORS as unknown as PresenzeCollaborator[]);
      result.current.setUsers(USERS as unknown as ApplicationUser[]);
    });

    expect(result.current.selectedMappings).toEqual({ "collab-bianchi": "8" });
  });
});

describe("useCollaboratorFilteredRows mapping status", () => {
  test.each(["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__", "ignota"])(
    "returns no rows for the out-of-union status %s",
    (mappedOnly) => {
      const state = { deferredSearch: "", mappedOnly, operaiGroupFilter: "all", visibleMappingRowsCount: 10 };
      const rows = [
        { id: "mapped", mapped: true },
        { id: "unmapped", mapped: false },
      ];

      const { result } = renderHook(() =>
        useCollaboratorFilteredRows(state as unknown as PresenzeCollaboratoriState, { rows } as unknown as CollaboratorRows),
      );

      expect(result.current.filteredRows).toEqual([]);
    },
  );
});
