"use client";

import { useEffect, useMemo, useState } from "react";

import { SharePermissionsCard } from "@/components/app/share-detail-panel-sections";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { useDomainData } from "@/hooks/use-domain-data";
import { getEffectivePermissions } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { EffectivePermission } from "@/types/api";

type ShareDetailPanelProps = {
  shareId: number;
  compact?: boolean;
  onClose?: () => void;
};

export function ShareDetailPanel({ shareId, compact = false, onClose }: ShareDetailPanelProps) {
  const [permissions, setPermissions] = useState<EffectivePermission[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showNoAccess, setShowNoAccess] = useState(false);
  const { users, shares } = useDomainData();

  useEffect(() => {
    async function loadDetails() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        setPermissions(await getEffectivePermissions(token));
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento dettaglio share"));
      }
    }

    void loadDetails();
  }, []);

  const share = shares.find((item) => item.id === shareId);
  const sharePermissions = useMemo(
    () => permissions.filter((permission) => permission.share_id === shareId),
    [permissions, shareId],
  );
  const visiblePermissions = useMemo(
    () =>
      showNoAccess
        ? sharePermissions
        : sharePermissions.filter(
            (permission) => permission.can_read || permission.can_write || permission.is_denied,
          ),
    [sharePermissions, showNoAccess],
  );

  return (
    <div className="page-stack">
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {!share ? (
        <EmptyState
          icon={SearchIcon}
          title="Cartella non trovata"
          description="La share richiesta non è disponibile nel dominio sincronizzato."
        />
      ) : (
        <>
          <article className="panel-card">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-medium text-gray-900">{share.name}</h3>
                  {share.sector ? <Badge variant="info">{share.sector}</Badge> : null}
                </div>
                <p className="mt-2 text-sm text-gray-500">{share.path}</p>
                <p className="mt-1 text-sm text-gray-500">{share.description ?? "Descrizione non disponibile"}</p>
              </div>
              <div className="flex items-start gap-3">
                {onClose ? (
                  <button className="btn-secondary" onClick={onClose} type="button">
                    Chiudi
                  </button>
                ) : null}
              </div>
            </div>
          </article>

          <SharePermissionsCard
            compact={compact}
            onShowNoAccessChange={setShowNoAccess}
            sharePermissions={sharePermissions}
            showNoAccess={showNoAccess}
            users={users}
            visiblePermissions={visiblePermissions}
          />
        </>
      )}
    </div>
  );
}
