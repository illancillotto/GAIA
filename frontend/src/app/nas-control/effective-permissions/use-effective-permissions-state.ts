import { FormEvent, useDeferredValue, useEffect, useMemo, useState } from "react";

import { useDomainData } from "@/hooks/use-domain-data";
import { calculatePermissionPreview, getEffectivePermissions } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { EffectivePermission, EffectivePermissionPreview, NasGroup, NasUser } from "@/types/api";

export type AccessFilter = "all" | "read" | "write" | "denied";

export type PermissionRow = {
  id: number;
  nasUser: string;
  share: string;
  canRead: boolean;
  canWrite: boolean;
  isDenied: boolean;
  sourceSummary: string;
};

export function subjectCandidatesFor(subjectType: string, groups: NasGroup[], users: NasUser[]): string[] {
  return subjectType === "group" ? groups.map((group) => group.name) : users.map((user) => user.username);
}

export function useEffectivePermissionsState() {
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [previewResults, setPreviewResults] = useState<EffectivePermissionPreview[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const [username, setUsername] = useState("");
  const [groupsInput, setGroupsInput] = useState("");
  const [shareName, setShareName] = useState("");
  const [subjectType, setSubjectType] = useState("group");
  const [subjectName, setSubjectName] = useState("");
  const [permissionLevel, setPermissionLevel] = useState("write");
  const [isDeny, setIsDeny] = useState(false);
  const { users, groups, shares, error: domainError } = useDomainData();

  const deferredSearchTerm = useDeferredValue(searchTerm);

  useEffect(() => {
    async function loadPermissions() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        setPermissions(await getEffectivePermissions(token));
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento permessi"));
      }
    }

    void loadPermissions();
  }, []);

  return {
    permissions,
    previewResults,
    setPreviewResults,
    error,
    previewError,
    setPreviewError,
    searchTerm,
    setSearchTerm,
    accessFilter,
    setAccessFilter,
    username,
    setUsername,
    groupsInput,
    setGroupsInput,
    shareName,
    setShareName,
    subjectType,
    setSubjectType,
    subjectName,
    setSubjectName,
    permissionLevel,
    setPermissionLevel,
    isDeny,
    setIsDeny,
    users,
    groups,
    shares,
    domainError,
    deferredSearchTerm,
  };
}

export type EffectivePermissionsState = ReturnType<typeof useEffectivePermissionsState>;

type PreviewFormDefaultsInput = Pick<
  EffectivePermissionsState,
  | "users" | "shares" | "groups" | "username" | "shareName" | "groupsInput" | "subjectType" | "subjectName"
  | "setUsername" | "setShareName" | "setGroupsInput" | "setSubjectName"
>;

export function usePreviewFormDefaults({
  users,
  shares,
  groups,
  username,
  shareName,
  groupsInput,
  subjectType,
  subjectName,
  setUsername,
  setShareName,
  setGroupsInput,
  setSubjectName,
}: PreviewFormDefaultsInput) {
  useEffect(() => {
    if (!username && users[0]?.username) {
      setUsername(users[0].username);
    }
    if (!shareName && shares[0]?.name) {
      setShareName(shares[0].name);
    }
    if (!groupsInput && groups[0]?.name) {
      setGroupsInput(groups[0].name);
    }
  }, [users, shares, groups, username, shareName, groupsInput, setUsername, setShareName, setGroupsInput]);

  useEffect(() => {
    const candidates = subjectCandidatesFor(subjectType, groups, users);
    if (candidates[0] && (!subjectName || !candidates.includes(subjectName))) {
      setSubjectName(candidates[0]);
    }
  }, [subjectType, users, groups, subjectName, setSubjectName]);
}

type PermissionRowsInput = Pick<
  EffectivePermissionsState,
  "permissions" | "users" | "shares" | "deferredSearchTerm" | "accessFilter"
>;

export function usePermissionRows({
  permissions,
  users,
  shares,
  deferredSearchTerm,
  accessFilter,
}: PermissionRowsInput) {
  const userLabelMap = useMemo(
    () => new Map(users.map((user) => [user.id, user.username])),
    [users],
  );

  const shareLabelMap = useMemo(
    () => new Map(shares.map((share) => [share.id, share.name])),
    [shares],
  );

  const rows = useMemo<PermissionRow[]>(
    () =>
      permissions.map((permission) => ({
        id: permission.id,
        nasUser: userLabelMap.get(permission.nas_user_id) ?? String(permission.nas_user_id),
        share: shareLabelMap.get(permission.share_id) ?? String(permission.share_id),
        canRead: permission.can_read,
        canWrite: permission.can_write,
        isDenied: permission.is_denied,
        sourceSummary: permission.source_summary,
      })),
    [permissions, userLabelMap, shareLabelMap],
  );

  const filteredRows = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.trim().toLowerCase();

    return rows.filter((row) => {
      if (accessFilter === "read" && !row.canRead) return false;
      if (accessFilter === "write" && !row.canWrite) return false;
      if (accessFilter === "denied" && !row.isDenied) return false;

      return [row.nasUser, row.share, row.sourceSummary].some((value) =>
        value.toLowerCase().includes(normalizedSearch),
      );
    });
  }, [rows, deferredSearchTerm, accessFilter]);

  return filteredRows;
}

export function createEffectivePermissionsActions(state: EffectivePermissionsState) {
  async function handlePreview(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = getStoredAccessToken();

    if (!token) {
      state.setPreviewError("Accedi prima di eseguire una preview.");
      return;
    }

    try {
      const result = await calculatePermissionPreview(
        token,
        [
          {
            username: state.username,
            groups: state.groupsInput
              .split(",")
              .map((value) => value.trim())
              .filter(Boolean),
          },
        ],
        [
          {
            share_name: state.shareName,
            subject_type: state.subjectType,
            subject_name: state.subjectName,
            permission_level: state.permissionLevel,
            is_deny: state.isDeny,
          },
        ],
      );

      state.setPreviewResults(result);
      state.setPreviewError(null);
    } catch (loadError) {
      state.setPreviewError(errorMessageOr(loadError, "Errore preview permessi"));
    }
  }

  return {
    handlePreview,
  };
}
