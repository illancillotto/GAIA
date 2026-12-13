import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";

import { getEffectivePermissions, getShares } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { EffectivePermission, Share } from "@/types/api";

export type SectorFilter = "all" | "with-sector" | "without-sector";

export type ShareRow = Share & {
  userCount: number;
  denyCount: number;
};

export function useSharesPageState() {
  const searchParams = useSearchParams();
  const [shares, setShares] = useState<Share[]>([]);
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedShareId, setSelectedShareId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState(searchParams.get("q")?.trim() ?? "");
  const [sectorFilter, setSectorFilter] = useState<SectorFilter>("all");

  const deferredSearchTerm = useDeferredValue(searchTerm);

  useEffect(() => {
    setSearchTerm(searchParams.get("q")?.trim() ?? "");
  }, [searchParams]);

  useEffect(() => {
    async function loadShares() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const [shareItems, permissionItems] = await Promise.all([getShares(token), getEffectivePermissions(token)]);
        setShares(shareItems);
        setPermissions(permissionItems);
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento share"));
      }
    }

    void loadShares();
  }, []);

  useEffect(() => {
    if (selectedShareId == null) return;

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedShareId(null);
      }
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selectedShareId]);

  return {
    shares,
    permissions,
    error,
    selectedShareId,
    setSelectedShareId,
    searchTerm,
    setSearchTerm,
    sectorFilter,
    setSectorFilter,
    deferredSearchTerm,
  };
}

export function useShareRows(
  shares: Share[],
  permissions: EffectivePermission[],
  deferredSearchTerm: string,
  sectorFilter: SectorFilter,
) {
  const shareRows = useMemo<ShareRow[]>(() => {
    return shares.map((share) => {
      const related = permissions.filter((permission) => permission.share_id === share.id);
      return {
        ...share,
        userCount: new Set(related.filter((item) => item.can_read || item.can_write).map((item) => item.nas_user_id)).size,
        denyCount: related.filter((item) => item.is_denied).length,
      };
    });
  }, [shares, permissions]);

  const filteredShares = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.trim().toLowerCase();

    return shareRows
      .filter((share) => {
        if (sectorFilter !== "all" && Boolean(share.sector) !== (sectorFilter === "with-sector")) return false;

        if (!normalizedSearch) return true;

        return [share.name, share.path, share.sector ?? "", share.description ?? ""].some((value) =>
          value.toLowerCase().includes(normalizedSearch),
        );
      })
      .sort((left, right) => left.name.localeCompare(right.name, "it"));
  }, [shareRows, deferredSearchTerm, sectorFilter]);

  return {
    shareRows,
    filteredShares,
  };
}
