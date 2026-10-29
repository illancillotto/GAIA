import { Badge } from "@/components/ui/badge";
import { UsersIcon } from "@/components/ui/icons";
import type { NasGroup } from "@/types/api";

export type GroupPermissionStats = {
  readOnlyUsers: number;
  writeUsers: number;
  mixedUsers: number;
};

type GroupCardProps = {
  group: NasGroup;
  isSystem: boolean;
  isSynologyService: boolean;
  stats: GroupPermissionStats;
};

const TECHNICAL_KIND_CLASS = "bg-gray-100 text-gray-500";

export function GroupCard({ group, isSystem, isSynologyService, stats }: GroupCardProps) {
  return (
    <article className="panel-card">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#D3EAD4] text-[#1D4E35]">
          <UsersIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900">{group.name}</p>
          <p className="mt-1 text-xs text-gray-400">{group.description ?? "Descrizione non disponibile"}</p>
          <div className="mt-2">
            {isSynologyService ? (
              <Badge className={TECHNICAL_KIND_CLASS}>Servizio Synology</Badge>
            ) : isSystem ? (
              <Badge className={TECHNICAL_KIND_CLASS}>Tecnico / sistema</Badge>
            ) : (
              <Badge className="bg-[#EAF3E8] text-[#1D4E35]">Operativo</Badge>
            )}
          </div>
        </div>
        {group.last_seen_snapshot_id != null ? (
          <Badge variant="success">Presente</Badge>
        ) : (
          <Badge variant="warning">Da verificare</Badge>
        )}
      </div>
      <div className="mt-4 overflow-hidden rounded-lg border border-gray-100">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs uppercase tracking-[0.08em] text-gray-400">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Lettura</th>
              <th className="px-3 py-2 text-left font-medium">Scrittura</th>
              <th className="px-3 py-2 text-left font-medium">Misto</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-gray-100 text-gray-700">
              <td className="px-3 py-2 font-medium">{stats.readOnlyUsers}</td>
              <td className="px-3 py-2 font-medium">{stats.writeUsers}</td>
              <td className="px-3 py-2 font-medium">{stats.mixedUsers}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-4 border-t border-gray-50 pt-3 text-xs text-gray-400">
        Ultimo snapshot: {group.last_seen_snapshot_id ?? "—"}
      </div>
    </article>
  );
}
