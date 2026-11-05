import { useDeferredValue, useEffect, useMemo, useState } from "react";

import { getEffectivePermissions, getNasGroups } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { EffectivePermission, NasGroup } from "@/types/api";

import type { GroupPermissionStats } from "./group-card";

export type SnapshotFilter = "all" | "with-snapshot" | "without-snapshot";
export type GroupScopeFilter = "operational" | "all";

const SYNOLOGY_SERVICE_GROUPS = new Set([
  "myds",
  "payment",
  "http",
  "filestation",
  "hybridsharesystem",
  "postfix",
]);

const SYSTEM_GROUP_NAME_PATTERNS = [
  /^avahi$/i,
  /^bind$/i,
  /^daemon$/i,
  /^dbus$/i,
  /^dovecot$/i,
  /^ftp$/i,
  /^ldap$/i,
  /^log$/i,
  /^lp$/i,
  /^maildrop$/i,
  /^mysql$/i,
  /^nobody$/i,
  /^ntp$/i,
  /^postgres$/i,
  /^python\d*$/i,
  /^root$/i,
  /^rpc$/i,
  /^smmsp$/i,
  /^syno/i,
  /^system$/i,
  /^taskmgr$/i,
  /^tokenmgr$/i,
  /^videodriver$/i,
  /^vmcomm$/i,
  /^wheel$/i,
  /service/i,
  /quickconnect/i,
  /storagemanager/i,
  /oauth/i,
  /securesignin/i,
];

export function isSystemGroup(group: NasGroup): boolean {
  const normalizedName = group.name.trim();
  const normalizedDescription = (group.description ?? "").trim().toLowerCase();

  if (
    normalizedDescription.startsWith("system default") ||
    normalizedDescription.includes("default group") ||
    normalizedDescription.includes("web services")
  ) {
    return true;
  }

  return SYSTEM_GROUP_NAME_PATTERNS.some((pattern) => pattern.test(normalizedName));
}

export function isSynologyServiceGroup(group: NasGroup): boolean {
  return SYNOLOGY_SERVICE_GROUPS.has(group.name.trim().toLowerCase());
}

function useGroupPermissionStats(groups: NasGroup[], permissions: EffectivePermission[]) {
  const permissionStatsByGroup = useMemo(() => {
    const stats = new Map<string, GroupPermissionStats>();

    // Una voce per ogni gruppo: le card di filteredGroups (sottoinsieme di groups) usano .get()!
    for (const group of groups) {
      const userStates = new Map<number, { hasRead: boolean; hasWrite: boolean }>();

      permissions.forEach((permission) => {
        if (!permission.source_summary.includes(`group:${group.name}:`)) {
          return;
        }

        const current = userStates.get(permission.nas_user_id) ?? { hasRead: false, hasWrite: false };
        if (permission.can_read) {
          current.hasRead = true;
        }
        if (permission.can_write) {
          current.hasWrite = true;
        }
        userStates.set(permission.nas_user_id, current);
      });

      let readOnlyUsers = 0;
      let writeUsers = 0;
      let mixedUsers = 0;

      userStates.forEach((state) => {
        if (state.hasRead && state.hasWrite) {
          mixedUsers += 1;
          return;
        }

        if (state.hasWrite) {
          writeUsers += 1;
          return;
        }

        if (state.hasRead) {
          readOnlyUsers += 1;
        }
      });

      stats.set(group.name, {
        readOnlyUsers,
        writeUsers,
        mixedUsers,
      });
    }

    return stats;
  }, [groups, permissions]);

  return permissionStatsByGroup;
}

export function useNasGroupsData() {
  const [groups, setGroups] = useState<NasGroup[]>([]);
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [snapshotFilter, setSnapshotFilter] = useState<SnapshotFilter>("all");
  const [scopeFilter, setScopeFilter] = useState<GroupScopeFilter>("operational");
  const [showSynologyServiceGroups, setShowSynologyServiceGroups] = useState(false);

  const deferredSearchTerm = useDeferredValue(searchTerm);

  useEffect(() => {
    async function loadGroups() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const [groupItems, permissionItems] = await Promise.all([
          getNasGroups(token),
          getEffectivePermissions(token),
        ]);
        setGroups(groupItems);
        setPermissions(permissionItems);
        setError(null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Errore caricamento gruppi");
      }
    }

    void loadGroups();
  }, []);

  const filteredGroups = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.trim().toLowerCase();

    return groups
      .filter((group) => {
        if (snapshotFilter === "with-snapshot" && group.last_seen_snapshot_id == null) return false;
        if (snapshotFilter === "without-snapshot" && group.last_seen_snapshot_id != null) return false;
        if (scopeFilter === "operational" && isSystemGroup(group)) return false;
        if (!showSynologyServiceGroups && isSynologyServiceGroup(group)) return false;

        return [group.name, group.description ?? ""].some((value) =>
          value.toLowerCase().includes(normalizedSearch),
        );
      })
      .sort((left, right) => left.name.localeCompare(right.name, "it"));
  }, [groups, deferredSearchTerm, snapshotFilter, scopeFilter, showSynologyServiceGroups]);

  const systemGroupCount = useMemo(
    () => groups.filter((group) => isSystemGroup(group)).length,
    [groups],
  );
  const operationalGroupCount = groups.length - systemGroupCount;
  const snapshotGroupCount = groups.filter((item) => item.last_seen_snapshot_id != null).length;
  const permissionStatsByGroup = useGroupPermissionStats(groups, permissions);

  return {
    groups,
    error,
    searchTerm,
    setSearchTerm,
    snapshotFilter,
    setSnapshotFilter,
    scopeFilter,
    setScopeFilter,
    showSynologyServiceGroups,
    setShowSynologyServiceGroups,
    filteredGroups,
    systemGroupCount,
    operationalGroupCount,
    snapshotGroupCount,
    permissionStatsByGroup,
  };
}
