"use client";

import { useEffect, useMemo, useState } from "react";

import { getEffectivePermissions, getNasGroups, getNasUsersForUsersSection, getReviews, getShares } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import {
  buildPermissionTree,
  filterPermissionTreeForDisplay,
  getAnomalousPermissions,
  parseSourceTokens,
} from "@/lib/permissions";
import { errorMessageOr } from "@/lib/presentation";
import type { EffectivePermission, NasGroup, NasUser, Review, Share } from "@/types/api";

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

export function useUserDetailData(userId: number) {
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

  return {
    error,
    user,
    shares,
    userPermissions,
    userReviews,
    anomalousPermissions,
    hasAnomalies,
    permissionTree,
    groupBadgeMeta,
    guessedGroups,
  };
}
