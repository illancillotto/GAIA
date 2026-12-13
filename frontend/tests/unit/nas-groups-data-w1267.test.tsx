import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { useNasGroupsData } from "@/app/nas-control/groups/use-nas-groups-data";

const mockGetStoredAccessToken = vi.fn();
const mockGetNasGroups = vi.fn();
const mockGetEffectivePermissions = vi.fn();

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getNasGroups: (...args: unknown[]) => mockGetNasGroups(...args),
  getEffectivePermissions: (...args: unknown[]) => mockGetEffectivePermissions(...args),
}));

const groups = [
  { id: 1, name: "ufficio", description: "Ufficio", last_seen_snapshot_id: 1 },
  { id: 2, name: "tecnico", description: null, last_seen_snapshot_id: null },
  { id: 3, name: "vuoto", description: "Nessun permesso", last_seen_snapshot_id: 2 },
];

function permission(id: number, nasUserId: number, canRead: boolean, canWrite: boolean, source: string) {
  return { id, nas_user_id: nasUserId, can_read: canRead, can_write: canWrite, source_summary: source };
}

// Conteggi distinti per colonna: read-only 2, write 3, mixed 1 su "ufficio".
const permissions = [
  permission(1, 10, true, false, "group:ufficio:read:allow"),
  permission(2, 11, true, false, "group:ufficio:read:allow"),
  permission(3, 12, false, true, "group:ufficio:write:allow"),
  permission(4, 13, false, true, "group:ufficio:write:allow"),
  permission(5, 14, false, true, "group:ufficio:write:allow"),
  // read e write da due righe distinte dello stesso utente -> mixed
  permission(6, 15, true, false, "group:ufficio:read:allow"),
  permission(7, 15, false, true, "group:ufficio:write:allow"),
  // nessun diritto -> non contato
  permission(8, 16, false, false, "group:ufficio:none"),
  // write prima, poi read sullo stesso utente in "tecnico" -> mixed
  permission(9, 20, false, true, "group:tecnico:write:allow"),
  permission(10, 20, true, false, "group:tecnico:read:allow"),
  // read+write sulla stessa riga -> mixed
  permission(11, 21, true, true, "group:tecnico:write:allow"),
  permission(12, 22, false, false, "group:tecnico:none"),
  permission(13, 22, false, false, "group:tecnico:none"),
  // sorgente non di gruppo o di gruppo con prefisso diverso: ignorata
  permission(14, 30, true, true, "user:mrossi:write:allow"),
  permission(15, 31, true, true, "group:ufficio-bis:write:allow"),
];

describe("useNasGroupsData permission stats (W1267)", () => {
  beforeEach(() => {
    mockGetStoredAccessToken.mockReset().mockReturnValue("token");
    mockGetNasGroups.mockReset().mockResolvedValue(groups);
    mockGetEffectivePermissions.mockReset().mockResolvedValue(permissions);
  });

  test("classifies each user as read-only, write or mixed per group", async () => {
    const { result } = renderHook(() => useNasGroupsData());

    await waitFor(() => expect(result.current.groups).toHaveLength(3));
    expect(mockGetNasGroups).toHaveBeenCalledWith("token");
    expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token");

    expect(Array.from(result.current.permissionStatsByGroup.entries())).toEqual([
      ["ufficio", { readOnlyUsers: 2, writeUsers: 3, mixedUsers: 1 }],
      ["tecnico", { readOnlyUsers: 0, writeUsers: 0, mixedUsers: 2 }],
      ["vuoto", { readOnlyUsers: 0, writeUsers: 0, mixedUsers: 0 }],
    ]);
    expect(result.current.systemGroupCount).toBe(0);
    expect(result.current.operationalGroupCount).toBe(3);
    expect(result.current.snapshotGroupCount).toBe(2);
    expect(result.current.error).toBeNull();
  });

  test("starts with an empty stats map before loading", () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    const { result } = renderHook(() => useNasGroupsData());

    expect(result.current.permissionStatsByGroup.size).toBe(0);
    expect(mockGetNasGroups).not.toHaveBeenCalled();
  });
});
