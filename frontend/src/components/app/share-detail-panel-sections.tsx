import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { PermissionBadge } from "@/components/ui/permission-badge";
import { PermissionFlagCells } from "@/components/ui/permission-flag-cells";
import { SourceTag } from "@/components/ui/source-tag";
import { getPermissionLevel } from "@/lib/presentation";
import { cn } from "@/lib/cn";
import type { EffectivePermission, NasUser } from "@/types/api";

type SharePermissionsCardProps = {
  sharePermissions: EffectivePermission[];
  visiblePermissions: EffectivePermission[];
  users: NasUser[];
  showNoAccess: boolean;
  onShowNoAccessChange: (checked: boolean) => void;
  compact: boolean;
};

export function SharePermissionsCard({
  sharePermissions,
  visiblePermissions,
  users,
  showNoAccess,
  onShowNoAccessChange,
  compact,
}: SharePermissionsCardProps) {
  return (
    <article className="panel-card overflow-hidden p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
        <div>
          <p className="section-title">Permessi effettivi</p>
          <p className="section-copy">Utenti, stato lettura/scrittura, deny e origine regola per questa share.</p>
        </div>
        <label className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">
          <input
            checked={showNoAccess}
            className="h-4 w-4 rounded border-gray-300 text-[#1D4E35] focus:ring-[#1D4E35]"
            onChange={(event) => onShowNoAccessChange(event.target.checked)}
            type="checkbox"
          />
          Mostra utenti senza accesso
        </label>
      </div>
      {visiblePermissions.length === 0 ? (
        <div className="p-5">
          <EmptyState
            icon={SearchIcon}
            title="Nessun accesso visibile"
            description={
              sharePermissions.length === 0
                ? "Per questa cartella non risultano permessi persistiti nell’ultimo snapshot."
                : "I record disponibili risultano tutti senza accesso. Attivare il toggle per visualizzarli."
            }
          />
        </div>
      ) : (
        <div className={cn("overflow-x-auto", compact ? "max-h-[26rem] overflow-y-auto" : "")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Utente NAS</th>
                <th>Permesso</th>
                <th>Lettura</th>
                <th>Scrittura</th>
                <th>Deny</th>
                <th>Origine</th>
              </tr>
            </thead>
            <tbody>
              {visiblePermissions.map((permission) => (
                <tr key={permission.id}>
                  <td>{users.find((user) => user.id === permission.nas_user_id)?.username ?? permission.nas_user_id}</td>
                  <td>
                    <PermissionBadge level={getPermissionLevel(permission)} />
                  </td>
                  <PermissionFlagCells permission={permission} />
                  <td>
                    <SourceTag source={permission.source_summary} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
