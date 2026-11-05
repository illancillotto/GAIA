import { type ReadonlyURLSearchParams, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";

import type { PermissionLevel } from "@/components/ui/permission-badge";
import { getEffectivePermissions, getNasGroups, getNasUsersForUsersSection } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { getAnomalousPermissions } from "@/lib/permissions";
import { errorMessageOr, getPermissionLevel } from "@/lib/presentation";
import type { EffectivePermission, NasGroup, NasUser } from "@/types/api";

export type ActivityFilter = "all" | "active" | "inactive";

export type UserRow = {
  id: number;
  username: string;
  fullName: string;
  sourceUid: string;
  isActive: boolean;
  groupNames: string[];
  groupSummary: string;
  accessibleShares: number;
  maxPermission: PermissionLevel;
  hasMultiSourceAnomaly: boolean;
  anomalyCount: number;
  lastSeenSnapshotId: number | null;
};

function searchTermFrom(searchParams: ReadonlyURLSearchParams): string {
  return searchParams.get("q")?.trim() ?? "";
}

export function useUsersPageState() {
  const searchParams = useSearchParams();
  const [users, setUsers] = useState<NasUser[]>([]);
  const [groups, setGroups] = useState<NasGroup[]>([]);
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState(searchTermFrom(searchParams));
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [pageSize, setPageSize] = useState<10 | 30 | 100>(30);

  const deferredSearchTerm = useDeferredValue(searchTerm);

  useEffect(() => {
    setSearchTerm(searchTermFrom(searchParams));
  }, [searchParams]);

  useEffect(() => {
    if (selectedUserId == null) return;

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedUserId(null);
      }
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selectedUserId]);

  useEffect(() => {
    async function loadUsers() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const [userItems, groupItems, permissionItems] = await Promise.all([
          getNasUsersForUsersSection(token),
          getNasGroups(token),
          getEffectivePermissions(token),
        ]);
        setUsers(userItems);
        setGroups(groupItems);
        setPermissions(permissionItems);
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento utenti"));
      }
    }

    void loadUsers();
  }, []);

  return {
    users,
    groups,
    permissions,
    error,
    selectedUserId,
    setSelectedUserId,
    searchTerm,
    setSearchTerm,
    activityFilter,
    setActivityFilter,
    groupFilter,
    setGroupFilter,
    pageSize,
    setPageSize,
    deferredSearchTerm,
  };
}

type UserRowsInput = Pick<
  ReturnType<typeof useUsersPageState>,
  "users" | "groups" | "permissions" | "deferredSearchTerm" | "activityFilter" | "groupFilter" | "pageSize"
>;

export function useUserRows({
  users,
  groups,
  permissions,
  deferredSearchTerm,
  activityFilter,
  groupFilter,
  pageSize,
}: UserRowsInput) {
  const rows = useMemo<UserRow[]>(() => {
    const permissionByUser = permissions.reduce<Map<number, EffectivePermission[]>>((map, permission) => {
      const current = map.get(permission.nas_user_id) ?? [];
      current.push(permission);
      map.set(permission.nas_user_id, current);
      return map;
    }, new Map());

    return users.map((user) => {
      const userPermissions = permissionByUser.get(user.id) ?? [];
      const anomalousPermissions = getAnomalousPermissions(userPermissions);
      const anomalyCount = anomalousPermissions.length;
      const hasMultiSourceAnomaly = anomalyCount > 0;
      const groupNames = groups
        .filter((group) =>
          userPermissions.some((permission) =>
            permission.source_summary.includes(`group:${group.name}:`),
          ),
        )
        .map((group) => group.name)
        .sort((left, right) => left.localeCompare(right, "it"));
      const maxPermission = userPermissions.reduce<PermissionLevel>((current, permission) => {
        const level = getPermissionLevel(permission);
        const rank = { none: 0, read: 1, rw: 2, deny: 3 };
        return rank[level] > rank[current] ? level : current;
      }, "none");

      return {
        id: user.id,
        username: user.username,
        fullName: user.full_name ?? "Nome non disponibile",
        sourceUid: user.source_uid ?? "—",
        isActive: user.is_active,
        groupNames,
        groupSummary: groupNames.length > 0 ? groupNames.join(", ") : "Nessun gruppo dedotto",
        accessibleShares: new Set(
          userPermissions.filter((permission) => permission.can_read || permission.can_write).map((item) => item.share_id),
        ).size,
        maxPermission,
        hasMultiSourceAnomaly,
        anomalyCount,
        lastSeenSnapshotId: user.last_seen_snapshot_id,
      };
    });
  }, [users, groups, permissions]);

  const availableGroupOptions = useMemo(
    () =>
      [...new Set(rows.flatMap((row) => row.groupNames))]
        .sort((left, right) => left.localeCompare(right, "it")),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.trim().toLowerCase();

    return rows.filter((row) => {
      if (activityFilter !== "all" && row.isActive !== (activityFilter === "active")) return false;
      if (groupFilter !== "all" && !row.groupNames.includes(groupFilter)) return false;

      return [row.username, row.fullName, row.sourceUid].some((value) =>
        value.toLowerCase().includes(normalizedSearch),
      );
    });
  }, [rows, deferredSearchTerm, activityFilter, groupFilter]);

  const visibleRows = useMemo(
    () => filteredRows.slice(0, pageSize),
    [filteredRows, pageSize],
  );

  return {
    rows,
    availableGroupOptions,
    filteredRows,
    visibleRows,
  };
}
