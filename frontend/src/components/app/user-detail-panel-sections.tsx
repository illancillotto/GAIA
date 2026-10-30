import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { PermissionBadge } from "@/components/ui/permission-badge";
import { SourceTag } from "@/components/ui/source-tag";
import { isEscalation, isMultiSourceAnomaly, type PermissionTreeNode } from "@/lib/permissions";
import { getPermissionLevel } from "@/lib/presentation";
import { cn } from "@/lib/cn";
import type { EffectivePermission, NasGroup, NasUser, Review, Share } from "@/types/api";

type UserDetailHeaderProps = {
  user: NasUser;
  guessedGroups: NasGroup[];
  secondaryGroupNames: Set<string>;
  onClose?: () => void;
};

export function UserDetailHeader({ user, guessedGroups, secondaryGroupNames, onClose }: UserDetailHeaderProps) {
  const displayName = user.full_name ?? user.username;

  return (
    <article className="panel-card">
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <Avatar label={displayName} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-medium text-gray-900">{displayName}</h3>
            <Badge variant={user.is_active ? "success" : "neutral"}>
              {user.is_active ? "Attivo" : "Inattivo"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            @{user.username} · UID {user.source_uid ?? "—"} · Snapshot {user.last_seen_snapshot_id ?? "—"}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {guessedGroups.length > 0 ? (
              guessedGroups.map((group) => (
                <Badge
                  key={group.id}
                  variant={secondaryGroupNames.has(group.name) ? "warning" : "info"}
                >
                  {group.name}
                </Badge>
              ))
            ) : (
              <Badge variant="neutral">Gruppi non dedotti</Badge>
            )}
          </div>
        </div>
        {onClose ? (
          <button className="btn-secondary self-start" onClick={onClose} type="button">
            Chiudi
          </button>
        ) : null}
      </div>
    </article>
  );
}

function UserPermissionRow({ node }: { node: PermissionTreeNode }) {
  const { permission, share } = node;
  const isAnomalous = isMultiSourceAnomaly(permission.source_summary);
  const hasEscalation = isEscalation(node);

  return (
    <tr
      className={isAnomalous ? "bg-amber-50" : undefined}
    >
      <td>
        <div
          className="flex items-center gap-1"
          style={{ paddingLeft: `${node.depth * 16}px` }}
        >
          {node.depth > 0 ? (
            <span className="select-none text-gray-300">↳</span>
          ) : null}
          <span
            className={node.depth > 0 ? "text-sm text-gray-700" : "text-sm font-medium text-gray-900"}
          >
            {share.name}
          </span>
        </div>
      </td>
      <td>
        <div className="inline-flex items-center">
          <PermissionBadge level={getPermissionLevel(permission)} />
          {hasEscalation ? (
            <span
              title="Livello di accesso superiore alla cartella padre. Verificare l'origine."
              className="ml-1 inline-flex cursor-help items-center rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-700"
            >
              ↑
            </span>
          ) : null}
          {isAnomalous ? (
            <span className="ml-1 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
              !
            </span>
          ) : null}
        </div>
      </td>
      <td>{permission.can_read ? "✓" : "—"}</td>
      <td>{permission.can_write ? "✓" : "—"}</td>
      <td>{permission.is_denied ? "✗" : "—"}</td>
      <td>
        <SourceTag source={permission.source_summary} expanded={isAnomalous} />
      </td>
    </tr>
  );
}

type UserPermissionsTabProps = {
  userPermissions: EffectivePermission[];
  permissionTree: PermissionTreeNode[];
  compact: boolean;
};

export function UserPermissionsTab({ userPermissions, permissionTree, compact }: UserPermissionsTabProps) {
  return userPermissions.length === 0 ? (
    <EmptyState
      icon={SearchIcon}
      title="Nessun permesso effettivo"
      description="Per questo utente non risultano record nel calcolo dell’ultimo snapshot."
    />
  ) : (
    <div className={cn("overflow-hidden rounded-xl border border-gray-100", compact ? "max-h-[26rem] overflow-y-auto" : "")}>
      <table className="data-table">
        <thead>
          <tr>
            <th>Cartella</th>
            <th>Permesso</th>
            <th>Lettura</th>
            <th>Scrittura</th>
            <th>Deny</th>
            <th>Origine</th>
          </tr>
        </thead>
        <tbody>
          {permissionTree.map((node) => (
            <UserPermissionRow key={node.permission.id} node={node} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

type UserReviewsTabProps = {
  userReviews: Review[];
  shares: Share[];
  compact: boolean;
};

export function UserReviewsTab({ userReviews, shares, compact }: UserReviewsTabProps) {
  return userReviews.length === 0 ? (
    <EmptyState
      icon={SearchIcon}
      title="Nessuna review"
      description="Non risultano review associate a questo utente."
    />
  ) : (
    <div className={cn("space-y-3", compact ? "max-h-[26rem] overflow-y-auto pr-1" : "")}>
      {userReviews.map((review) => (
        <div key={review.id} className="rounded-lg border border-gray-100 bg-gray-50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-gray-900">
                {shares.find((share) => share.id === review.share_id)?.name ?? review.share_id}
              </p>
              <p className="text-xs text-gray-400">
                Snapshot #{review.snapshot_id ?? "—"} · Reviewer #{review.reviewer_user_id}
              </p>
            </div>
            <Badge variant={review.decision === "approved" ? "success" : review.decision === "revoked" ? "danger" : "warning"}>
              {review.decision}
            </Badge>
          </div>
          <p className="mt-3 text-sm text-gray-600">{review.note ?? "Nessuna nota disponibile."}</p>
        </div>
      ))}
    </div>
  );
}
