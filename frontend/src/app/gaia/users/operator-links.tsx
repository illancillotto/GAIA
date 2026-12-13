"use client";

import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { ApplicationUser, CurrentUser } from "@/types/api";

function formatGateMobileConsoleRoleLabel(role: string | null | undefined): string {
  if (role === "console_admin") return "Console admin";
  if (role === "device_manager") return "Device manager";
  if (role === "team_manager") return "Team manager";
  if (role === "viewer") return "Viewer";
  return "Ruolo non assegnato";
}

function OperatorDashboardLink({ operatorId, currentUser }: { operatorId: string; currentUser: CurrentUser | null }) {
  if (currentUser?.role !== "admin" && currentUser?.role !== "super_admin") return null;
  return (
    <Link
      className="btn-secondary text-center"
      href={`/gaia/users/operatori-cruscotto?operatorId=${encodeURIComponent(operatorId)}`}
    >
      Apri nel cruscotto operatori
    </Link>
  );
}

export function GaiaUserIdentityCell({ user }: { user: ApplicationUser }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar label={user.username} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-[#1D4E35]">
          <button type="button" className="hover:underline" aria-label={`Apri la scheda di ${user.username}`}>{user.full_name || user.username}</button>
          {user.gate_mobile_console ? (
            <span title="Collegato a un operatore WhiteCompany" className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">WhiteCompany</span>
          ) : null}
        </p>
        <p className="truncate text-xs text-gray-400">{user.full_name ? `${user.username} · ` : ""}{user.email}</p>
      </div>
    </div>
  );
}

export function GateMobileCard({ user, currentUser }: { user: ApplicationUser; currentUser: CurrentUser | null }) {
  return (
    <div className="rounded-2xl border border-[#dfe7dc] bg-[#f8fbf8] p-4 lg:col-span-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-gray-800">GaTe Mobile</p>
          <p className="mt-1 text-xs leading-5 text-gray-500">
            Accesso all&apos;app degli operatori. Si modifica in Operazioni.
          </p>
        </div>
        {user.gate_mobile_console ? (
          <Badge variant={user.gate_mobile_console.enabled ? "success" : "neutral"}>
            {user.gate_mobile_console.enabled ? "Attivo" : "Non attivo"}
          </Badge>
        ) : (
          <Badge variant="neutral">Non collegato</Badge>
        )}
      </div>

      {user.gate_mobile_console ? (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-gray-600">
            <p>
              <span className="font-medium text-gray-900">Ruolo console:</span>{" "}
              {formatGateMobileConsoleRoleLabel(user.gate_mobile_console.role)}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <OperatorDashboardLink operatorId={user.gate_mobile_console.operator_id} currentUser={currentUser} />
            <a
              className="btn-secondary text-center"
              href={`/operazioni/operatori?operatorId=${encodeURIComponent(user.gate_mobile_console.operator_id)}&from=gaia-users`}
            >
              Gestisci in Operazioni
            </a>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-500">
          Nessun operatore collegato a questo utente.
        </p>
      )}
    </div>
  );
}
