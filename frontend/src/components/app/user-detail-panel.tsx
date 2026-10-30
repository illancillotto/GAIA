"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { UserDetailHeader, UserPermissionsTab, UserReviewsTab } from "@/components/app/user-detail-panel-sections";
import { getEffectivePermissions, getNasGroups, getNasUsersForUsersSection, getReviews, getShares } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import {
  buildPermissionTree,
  filterPermissionTreeForDisplay,
  getAnomalousPermissions,
  parseSourceTokens,
} from "@/lib/permissions";
import { errorMessageOr } from "@/lib/presentation";
import { cn } from "@/lib/cn";
import type { EffectivePermission, NasGroup, NasUser, Review, Share } from "@/types/api";

type TabKey = "permissions" | "reviews" | "activity";

type UserDetailPanelProps = {
  userId: number;
  compact?: boolean;
  onClose?: () => void;
};

function groupLevelRank(level: string): number {
  return level.toLowerCase().includes("write")
    ? 2
    : level.toLowerCase().includes("read")
      ? 1
      : 0;
}

function buildGroupBadgeMeta(userPermissions: EffectivePermission[]) {
  const stats = new Map<
    string,
    {
      firstSeenAt: number;
      lowestLevelRank: number;
      isSecondary: boolean;
    }
  >();

  userPermissions.forEach((permission, permissionIndex) => {
    const tokens = parseSourceTokens(permission.source_summary);
    const groupTokens = tokens.filter((token) => token.type === "group");

    groupTokens.forEach((token) => {
      const existing = stats.get(token.name);
      const levelRank = groupLevelRank(token.level);

      if (!existing) {
        stats.set(token.name, {
          firstSeenAt: permissionIndex,
          lowestLevelRank: levelRank,
          isSecondary: false,
        });
        return;
      }

      existing.lowestLevelRank = Math.min(existing.lowestLevelRank, levelRank);
    });

    if (!permission.can_write) {
      return;
    }

    const groupRanks = groupTokens.map((token) => ({
      name: token.name,
      rank: groupLevelRank(token.level),
    }));

    if (groupRanks.length < 2) {
      return;
    }

    const minRank = Math.min(...groupRanks.map((token) => token.rank));
    const maxRank = Math.max(...groupRanks.map((token) => token.rank));

    if (maxRank <= minRank) {
      return;
    }

    groupRanks
      .filter((token) => token.rank === maxRank)
      .forEach((token) => {
        // Every group token of this permission was registered in `stats` by the loop above.
        stats.get(token.name)!.isSecondary = true;
      });
  });

  const orderedGroups = Array.from(stats.entries()).sort((left, right) => {
    const [, leftMeta] = left;
    const [, rightMeta] = right;

    if (leftMeta.lowestLevelRank !== rightMeta.lowestLevelRank) {
      return leftMeta.lowestLevelRank - rightMeta.lowestLevelRank;
    }

    return leftMeta.firstSeenAt - rightMeta.firstSeenAt;
  });

  const primaryGroupName = orderedGroups[0]?.[0] ?? null;
  const secondaryGroupNames = new Set(
    orderedGroups
      .filter(([groupName, meta]) => meta.isSecondary && groupName !== primaryGroupName)
      .map(([groupName]) => groupName),
  );

  return {
    orderedGroups,
    secondaryGroupNames,
  };
}

export function UserDetailPanel({ userId, compact = false, onClose }: UserDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("permissions");
  const [users, setUsers] = useState<NasUser[]>([]);
  const [groups, setGroups] = useState<NasGroup[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadDetails() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const [userItems, groupItems, shareItems, permissionItems, reviewItems] = await Promise.all([
          getNasUsersForUsersSection(token),
          getNasGroups(token),
          getShares(token),
          getEffectivePermissions(token),
          getReviews(token),
        ]);
        setUsers(userItems);
        setGroups(groupItems);
        setShares(shareItems);
        setPermissions(permissionItems);
        setReviews(reviewItems);
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento dettaglio utente"));
      }
    }

    void loadDetails();
  }, []);

  const user = users.find((item) => item.id === userId);

  const userPermissions = useMemo(
    () => permissions.filter((permission) => permission.nas_user_id === userId),
    [permissions, userId],
  );
  const userReviews = useMemo(
    () => reviews.filter((review) => review.nas_user_id === userId),
    [reviews, userId],
  );
  const anomalousPermissions = useMemo(
    () => getAnomalousPermissions(userPermissions),
    [userPermissions],
  );
  const hasAnomalies = anomalousPermissions.length > 0;
  const permissionTree = useMemo(
    () => filterPermissionTreeForDisplay(buildPermissionTree(userPermissions, shares)),
    [shares, userPermissions],
  );

  const groupBadgeMeta = useMemo(() => buildGroupBadgeMeta(userPermissions), [userPermissions]);

  const guessedGroups = useMemo(() => {
    return groupBadgeMeta.orderedGroups
      .map(([groupName]) => groups.find((group) => group.name === groupName))
      .filter((group): group is (typeof groups)[number] => Boolean(group));
  }, [groupBadgeMeta.orderedGroups, groups]);

  return (
    <div className="page-stack">
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {!user ? (
        <article className="panel-card">
          <EmptyState
            icon={SearchIcon}
            title="Utente non trovato"
            description="Il record richiesto non è disponibile nel dominio sincronizzato."
          />
        </article>
      ) : (
        <>
          <UserDetailHeader
            user={user}
            guessedGroups={guessedGroups}
            secondaryGroupNames={groupBadgeMeta.secondaryGroupNames}
            onClose={onClose}
          />

          <article className="panel-card">
            {hasAnomalies ? (
              <AlertBanner title="Permessi da origini multiple rilevati" variant="warning">
                <p>
                  {anomalousPermissions.length === 1
                    ? "1 cartella ha un livello di accesso derivante da un gruppo secondario."
                    : `${anomalousPermissions.length} cartelle hanno livelli di accesso derivanti da gruppi secondari.`}{" "}
                  Verificare le origini nella colonna Origine e valutare una review.
                </p>
              </AlertBanner>
            ) : null}

            <div className={cn("flex flex-wrap gap-2", hasAnomalies ? "mt-4 mb-4" : "mb-4")}>
              {([
                ["permissions", "Permessi effettivi"],
                ["reviews", "Review"],
                ["activity", "Attività"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  className={key === activeTab ? "btn-primary" : "btn-secondary"}
                  onClick={() => setActiveTab(key)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>

            {activeTab === "permissions" ? (
              <UserPermissionsTab userPermissions={userPermissions} permissionTree={permissionTree} compact={compact} />
            ) : null}

            {activeTab === "reviews" ? (
              <UserReviewsTab userReviews={userReviews} shares={shares} compact={compact} />
            ) : null}

            {activeTab === "activity" ? (
              <div className="space-y-3 text-sm text-gray-600">
                <p>Record ultimo snapshot: {user.last_seen_snapshot_id ?? "—"}</p>
                <p>Permessi persistiti: {userPermissions.length}</p>
                <p>Review associate: {userReviews.length}</p>
                {!compact ? (
                  <Link className="font-medium text-[#1D4E35]" href="/nas-control/users">
                    Torna all’elenco utenti
                  </Link>
                ) : null}
              </div>
            ) : null}
          </article>
        </>
      )}
    </div>
  );
}
