import type { ReactNode } from "react";

import { formatDateTime, formatRecency, moduleLabel, type UserPresence } from "./user-model";
import type { ApplicationUser } from "@/types/api";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-gray-900">{children}</dd>
    </div>
  );
}

function RecentRoutes({ routes }: { routes: UserPresence["recent_routes"] }) {
  if (routes.length === 0) return null;
  return (
    <div>
      <h4 className="text-xs text-gray-500">Ultime pagine aperte</h4>
      <ul className="mt-1 divide-y divide-gray-100">
        {routes.slice(0, 4).map((route) => (
          <li key={`${route.path}-${route.seen_at}`} className="flex justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate text-gray-800" title={route.path}>{route.route_label || route.path}</span>
            <span className="shrink-0 text-gray-400">{formatDateTime(route.seen_at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OnlineNow({ user, presence }: { user: ApplicationUser; presence: UserPresence }) {
  return (
    <div className="space-y-4">
      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact label="Ultimo segnale">{formatRecency(presence.minutes_since_last_seen)}{presence.visible ? "" : " (scheda in secondo piano)"}</Fact>
        <Fact label="Modulo">{moduleLabel(presence.module_key) || "n/d"}</Fact>
        <Fact label="Pagina">{presence.route_label || presence.path || "n/d"}</Fact>
        <Fact label="Sta facendo">{presence.action_label || "n/d"}</Fact>
      </dl>
      {presence.path ? (
        <div className="flex flex-wrap gap-2">
          <a className="btn-secondary" href={presence.path}>Apri la stessa pagina</a>
          {presence.module_key === "operazioni"
            ? <a className="btn-secondary" href={`/operazioni/attivita?operator_user_id=${user.id}`}>Vedi attività operatore</a>
            : null}
        </div>
      ) : null}
      <RecentRoutes routes={presence.recent_routes} />
    </div>
  );
}

export function UserActivityTab({ user, presence }: { user: ApplicationUser; presence: UserPresence | null }) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-3 text-sm font-medium text-gray-700">Accessi</h3>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Fact label="Ultimo accesso">{formatDateTime(user.last_login_at)}</Fact>
          <Fact label="Indirizzo IP">{user.last_login_ip || "n/d"}</Fact>
          <Fact label="Numero di accessi">{user.login_count}</Fact>
        </dl>
      </section>
      <section className="border-t border-gray-100 pt-5">
        <h3 className="mb-3 text-sm font-medium text-gray-700">In questo momento</h3>
        {presence
          ? <OnlineNow user={user} presence={presence} />
          : <p className="text-sm text-gray-500">Non è online: nessuna attività negli ultimi 15 minuti.</p>}
      </section>
    </div>
  );
}
