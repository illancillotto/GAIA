"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { ApplicationUser, CurrentUser } from "@/types/api";

function queryParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name);
}

export function initialOperatorId(operators: { id: string }[]): string | null {
  const requested = queryParam("operatorId");
  const match = operators.find((operator) => operator.id === requested) ?? operators[0];
  return match?.id ?? null;
}

/** Apre una sola volta l'utente indicato da `?userId=`, se presente fra quelli gestibili. */
export function useRequestedUser(users: ApplicationUser[], select: (userId: number) => void): void {
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current || users.length === 0) return;
    handled.current = true;
    const requested = Number(queryParam("userId"));
    if (users.some((user) => user.id === requested)) select(requested);
  }, [users, select]);
}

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
          {user.username}
          {user.gate_mobile_console ? (
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">Operatore</span>
          ) : null}
        </p>
        <p className="truncate text-xs text-gray-400">{user.email}</p>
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
            Stato readonly ereditato dall&apos;operatore collegato in Operazioni. La modifica resta nel dominio Operazioni.
          </p>
        </div>
        {user.gate_mobile_console ? (
          <Badge variant={user.gate_mobile_console.enabled ? "success" : "neutral"}>
            {user.gate_mobile_console.enabled ? "Enabled" : "Disabled"}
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
            <p className="mt-1">
              <span className="font-medium text-gray-900">Operatore linked:</span>{" "}
              {user.gate_mobile_console.operator_id}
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
          Nessun operatore Operazioni collegato a questo utente GAIA.
        </p>
      )}
    </div>
  );
}

type OperatorStatusBadgesProps = {
  operator: { enabled: boolean; gaia_user_id: number | null };
  gaiaUser: ApplicationUser | null | undefined;
  missingPresenze: boolean;
  blockedEvents: number;
};

export function OperatorStatusBadges({ operator, gaiaUser, missingPresenze, blockedEvents }: OperatorStatusBadgesProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {operator.enabled ? <Badge variant="success">Operatore attivo</Badge> : <Badge variant="danger">Operatore disabilitato</Badge>}
      {gaiaUser && !gaiaUser.is_active ? <Badge variant="danger">Account GAIA inattivo</Badge> : null}
      {missingPresenze ? <Badge variant="warning">Senza mapping giornaliere</Badge> : null}
      {blockedEvents > 0 ? <Badge variant="warning">{blockedEvents} blocchi rete</Badge> : null}
      {operator.gaia_user_id != null ? (
        <Link className="btn-secondary" href={`/gaia/users?userId=${operator.gaia_user_id}`}>
          Gestisci utente GAIA
        </Link>
      ) : null}
    </div>
  );
}
