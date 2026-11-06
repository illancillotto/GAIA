import type { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  getCurrentUser,
  getDashboardSummary,
  getEffectivePermissions,
  getMyPermissions,
  getNasUsersForUsersSection,
  SESSION_BOOTSTRAP_TIMEOUT_MS,
  getShares,
  isAuthError,
} from "@/lib/api";
import { clearStoredAccessToken, getStoredAccessToken } from "@/lib/auth";
import { hasSectionAccess } from "@/lib/section-access";
import type { CurrentUser, DashboardSummary, EffectivePermission, NasUser, Share } from "@/types/api";

const emptySummary: DashboardSummary = {
  nas_users: 0,
  nas_groups: 0,
  shares: 0,
  reviews: 0,
  snapshots: 0,
  sync_runs: 0,
};

export function useAccessiPageState(router: ReturnType<typeof useRouter>) {
  const [summary, setSummary] = useState<DashboardSummary>(emptySummary);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [users, setUsers] = useState<NasUser[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [grantedSectionKeys, setGrantedSectionKeys] = useState<string[]>([]);

  useEffect(() => {
    async function loadDashboard() {
      const token = getStoredAccessToken();

      if (!token) {
        setCurrentUser(null);
        setSummary(emptySummary);
        setUsers([]);
        setShares([]);
        setPermissions([]);
        setGrantedSectionKeys([]);
        setLoadError("Accesso richiesto. Effettua il login.");
        setIsCheckingSession(false);
        router.replace("/login");
        return;
      }

      try {
        const [user, dashboardSummary, permissionSummary, shareItems, permissionItems] = await Promise.all([
          getCurrentUser(token, { timeoutMs: SESSION_BOOTSTRAP_TIMEOUT_MS }),
          getDashboardSummary(token, { timeoutMs: SESSION_BOOTSTRAP_TIMEOUT_MS }),
          getMyPermissions(token, { timeoutMs: SESSION_BOOTSTRAP_TIMEOUT_MS }),
          getShares(token),
          getEffectivePermissions(token),
        ]);
        const canAccessUsersSection = hasSectionAccess(permissionSummary.granted_keys, "accessi.users");
        const nasUsers = canAccessUsersSection ? await getNasUsersForUsersSection(token) : [];

        setCurrentUser(user);
        setSummary(dashboardSummary);
        setGrantedSectionKeys(permissionSummary.granted_keys);
        setUsers(nasUsers);
        setShares(shareItems);
        setPermissions(permissionItems);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore imprevisto");
        if (isAuthError(error)) {
          clearStoredAccessToken();
          setCurrentUser(null);
          setSummary(emptySummary);
          setGrantedSectionKeys([]);
          router.replace("/login");
        }
      } finally {
        setIsCheckingSession(false);
      }
    }

    void loadDashboard();
  }, [router]);

  function handleLogout(): void {
    setCurrentUser(null);
    setSummary(emptySummary);
    setGrantedSectionKeys([]);
    router.replace("/login");
  }

  return {
    summary,
    currentUser,
    users,
    shares,
    permissions,
    loadError,
    isCheckingSession,
    grantedSectionKeys,
    handleLogout,
  };
}

export function useAccessiDashboardRows(users: NasUser[], shares: Share[], permissions: EffectivePermission[]) {
  const recentUsers = useMemo(
    () =>
      [...users]
        .sort((left, right) => right.id - left.id)
        .slice(0, 5),
    [users],
  );

  const recentShares = useMemo(
    () =>
      [...shares]
        .sort((left, right) => left.name.localeCompare(right.name, "it"))
        .slice(0, 5),
    [shares],
  );

  const recentRootSharesWithUsers = useMemo(() => {
    const shareMap = new Map(shares.map((share) => [share.id, share]));
    const userMap = new Map(users.map((user) => [user.id, user]));

    return [...shares]
      .filter((share) => share.parent_id == null)
      .sort((left, right) => left.name.localeCompare(right.name, "it"))
      .slice(0, 6)
      .map((share) => {
        const accessibleUsers = Array.from(
          new Set(
            permissions
              .filter((permission) => {
                const permissionShare = shareMap.get(permission.share_id);

                if (!permissionShare) {
                  return false;
                }

                const isOnBranch =
                  permissionShare.id === share.id ||
                  permissionShare.path.startsWith(`${share.path}/`);

                if (!isOnBranch) {
                  return false;
                }

                return permission.can_read || permission.can_write;
              })
              .map((permission) => userMap.get(permission.nas_user_id)?.username)
              .filter((username): username is string => Boolean(username)),
          ),
        ).sort((left, right) => left.localeCompare(right, "it"));

        return {
          share,
          accessibleUsers,
        };
      });
  }, [permissions, shares, users]);

  return {
    recentUsers,
    recentShares,
    recentRootSharesWithUsers,
  };
}
