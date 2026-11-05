import Link from "next/link";
import type { ReactNode } from "react";

import { formatNumber } from "@/app/home-role-status-stats";
import type { UserPresenceSummary } from "@/types/api";

function HomePresenceStat({ label, value }: { label: ReactNode; value: string }) {
  return (
    <div className="rounded-lg bg-white/80 px-4 py-3">
      <p className="text-[11px] uppercase tracking-[0.12em] text-outline">{label}</p>
      <p className="mt-1 text-2xl font-headline text-primary">{value}</p>
    </div>
  );
}

export function HomePresenceSection({
  presenceSummary,
  recentPresencePreview,
}: {
  presenceSummary: UserPresenceSummary;
  recentPresencePreview: UserPresenceSummary["items"];
}) {
  return (
    <section className="mt-10">
      <Link
        href="/gaia/users/attivita"
        className="block rounded-2xl bg-surface-container-low p-6 transition-all duration-300 hover:shadow-md"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-medium text-primary text-sm tracking-wide">Attività utenti GAIA</p>
            <p className="mt-1 text-sm text-on-surface-variant">
              Presenza applicativa recente basata su heartbeat, non online reale websocket.
            </p>
          </div>
          <span className="material-symbols-outlined text-primary text-xl">groups</span>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <HomePresenceStat label={<>Attivi {presenceSummary.window_minutes} min</>} value={formatNumber(presenceSummary.active_users)} />
          <HomePresenceStat label="Schede visibili" value={formatNumber(presenceSummary.visible_users)} />
          <HomePresenceStat label="Moduli coinvolti" value={formatNumber(presenceSummary.by_module.length)} />
        </div>
        <div className="mt-4 space-y-2">
          {recentPresencePreview.length === 0 ? (
            <p className="text-sm text-outline">Nessuna attività rilevata nella finestra corrente.</p>
          ) : (
            recentPresencePreview.map((item) => (
              <div key={item.user_id} className="flex items-center justify-between gap-3 rounded-lg border border-white/70 bg-white/70 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-primary">{item.full_name || item.username}</p>
                  <p className="truncate text-xs text-outline">{item.route_label || item.path}</p>
                </div>
                <p className="shrink-0 text-xs text-outline">{item.minutes_since_last_seen} min fa</p>
              </div>
            ))
          )}
        </div>
        <div className="mt-4 flex items-center justify-end text-sm font-medium text-primary">
          Apri dettaglio
          <span className="material-symbols-outlined ml-2 text-[18px]">arrow_forward</span>
        </div>
      </Link>
    </section>
  );
}
