import { Badge } from "@/components/ui/badge";

export type UserPresenceCellRow = {
  presenceModule: string | null;
  presencePath: string | null;
  presenceRouteLabel: string | null;
  presenceVisible: boolean;
  presenceMinutesSinceLastSeen: number | null;
};

export function formatPresenceRecency(minutes: number): string {
  if (minutes <= 0) return "Attivo adesso";
  if (minutes === 1) return "Attivo 1 min fa";
  return `Attivo ${minutes} min fa`;
}

export function getRoleBadgeVariant(role: string): "danger" | "warning" | "info" {
  return role === "super_admin" ? "danger" : role === "admin" ? "warning" : "info";
}

export function UserStatusBadge({ isActive }: { isActive: boolean }) {
  return <Badge variant={isActive ? "success" : "neutral"}>{isActive ? "Attivo" : "Inattivo"}</Badge>;
}

export function PresenceVisibilityBadge({ visible }: { visible: boolean }) {
  return (
    <Badge variant={visible ? "success" : "neutral"}>
      {visible ? "Scheda visibile" : "In background"}
    </Badge>
  );
}

export function UserPresenceCell({ row }: { row: UserPresenceCellRow }) {
  return row.presenceMinutesSinceLastSeen == null ? (
    <div className="text-sm text-gray-500">
      <p>Nessun segnale</p>
      <p className="text-xs text-gray-400">Fuori finestra 15 min</p>
    </div>
  ) : (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <PresenceVisibilityBadge visible={row.presenceVisible} />
        {row.presenceModule ? <Badge variant="info">{row.presenceModule}</Badge> : null}
      </div>
      <p className="text-xs text-gray-500">{formatPresenceRecency(row.presenceMinutesSinceLastSeen)}</p>
      <p className="truncate text-xs text-gray-400">{row.presenceRouteLabel || row.presencePath || "n/d"}</p>
    </div>
  );
}
