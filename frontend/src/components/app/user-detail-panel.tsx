"use client";

import Link from "next/link";
import { useState } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { UserDetailHeader, UserPermissionsTab, UserReviewsTab } from "@/components/app/user-detail-panel-sections";
import { useUserDetailData } from "@/components/app/use-user-detail-data";
import { cn } from "@/lib/cn";

type TabKey = "permissions" | "reviews" | "activity";

type UserDetailPanelProps = {
  userId: number;
  compact?: boolean;
  onClose?: () => void;
};

export function UserDetailPanel({ userId, compact = false, onClose }: UserDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("permissions");
  const detail = useUserDetailData(userId);

  return (
    <div className="page-stack">
      {detail.error ? <p className="text-sm text-red-600">{detail.error}</p> : null}

      {!detail.user ? (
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
            user={detail.user}
            guessedGroups={detail.guessedGroups}
            secondaryGroupNames={detail.groupBadgeMeta.secondaryGroupNames}
            onClose={onClose}
          />

          <article className="panel-card">
            {detail.hasAnomalies ? (
              <AlertBanner title="Permessi da origini multiple rilevati" variant="warning">
                <p>
                  {detail.anomalousPermissions.length === 1
                    ? "1 cartella ha un livello di accesso derivante da un gruppo secondario."
                    : `${detail.anomalousPermissions.length} cartelle hanno livelli di accesso derivanti da gruppi secondari.`}{" "}
                  Verificare le origini nella colonna Origine e valutare una review.
                </p>
              </AlertBanner>
            ) : null}

            <div className={cn("flex flex-wrap gap-2", detail.hasAnomalies ? "mt-4 mb-4" : "mb-4")}>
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
              <UserPermissionsTab
                userPermissions={detail.userPermissions}
                permissionTree={detail.permissionTree}
                compact={compact}
              />
            ) : null}

            {activeTab === "reviews" ? (
              <UserReviewsTab userReviews={detail.userReviews} shares={detail.shares} compact={compact} />
            ) : null}

            {activeTab === "activity" ? (
              <div className="space-y-3 text-sm text-gray-600">
                <p>Record ultimo snapshot: {detail.user.last_seen_snapshot_id ?? "—"}</p>
                <p>Permessi persistiti: {detail.userPermissions.length}</p>
                <p>Review associate: {detail.userReviews.length}</p>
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
