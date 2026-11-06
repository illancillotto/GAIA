import Link from "next/link";

import { OperationalSearchBox } from "@/components/search/operational-search-box";
import type { HomeRoleStatusStat } from "@/app/home-role-status-stats";
import type { CurrentUser } from "@/types/api";

export function HomeHero({
  currentUser,
  grantedSectionKeys,
}: {
  currentUser: CurrentUser;
  grantedSectionKeys: string[];
}) {
  return (
    <section className="mb-10 flex min-h-[42vh] flex-col items-center justify-center text-center md:mb-16 md:min-h-[58vh]">
      <div className="w-full max-w-4xl">
        <p className="mb-5 text-xs font-label uppercase tracking-[0.28em] text-outline">Hub operativo GAIA</p>
        <h1 className="font-headline text-5xl font-semibold italic leading-none text-[#123826] sm:text-6xl md:text-8xl">
          GAIA
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg font-body text-outline leading-relaxed">
          Cerca in utenze, ruolo e catasto da un unico punto: soggetti, codici fiscali,
          avvisi, fogli, particelle e documenti.
        </p>
        <OperationalSearchBox
          currentUser={currentUser}
          grantedSectionKeys={grantedSectionKeys}
          variant="hero"
          autoFocus
          className="mx-auto mt-9 max-w-3xl"
        />
        <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
          {["Utenze", "Ruolo", "Catasto"].map((label) => (
            <span key={label} className="rounded-full bg-surface-container-low px-4 py-2 text-on-surface-variant">
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export function HomeStatusSection({
  roleStatusStats,
  canOpenGisPlatform,
}: {
  roleStatusStats: HomeRoleStatusStat[];
  canOpenGisPlatform: boolean;
}) {
  return (
    <section className="mb-10 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="rounded-3xl border border-surface-container-high bg-white/75 px-5 py-4 shadow-sm">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
          <div className="shrink-0 text-left">
            <h2 className="text-sm font-label uppercase tracking-[0.18em] text-primary">Stato operativo</h2>
            <p className="mt-1 text-xs text-outline">Sintesi piattaforma e profilo corrente.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {roleStatusStats.map((stat) => (
              <div
                key={`quick-${stat.label}`}
                className="inline-flex items-center gap-2 rounded-full bg-surface-container-low px-3 py-2 text-sm text-on-surface-variant"
                title={stat.copy}
              >
                <span className="material-symbols-outlined text-primary text-[17px]" aria-hidden="true">{stat.icon}</span>
                <span className="text-outline">{stat.label}</span>
                <span className="font-headline text-base font-semibold text-primary">{stat.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {canOpenGisPlatform ? (
        <Link
          href="/gis/catalogo"
          aria-label="Apri GIS Platform"
          className="group flex min-h-[104px] items-center justify-between overflow-hidden rounded-3xl border border-emerald-900/30 bg-[linear-gradient(135deg,#123826_0%,#173d2a_52%,#0f2c20_100%)] px-5 py-4 text-white shadow-sm transition hover:border-emerald-200/45 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-label uppercase tracking-[0.18em] text-emerald-100/75">Mappa operativa</p>
            <h2 className="mt-1 text-2xl font-headline font-semibold">GIS Platform</h2>
            <p className="mt-1 text-sm text-emerald-50/80">Catalogo layer, particelle e viste geospaziali.</p>
          </div>
          <span
            className="material-symbols-outlined rounded-full bg-white/12 px-3 py-3 text-3xl text-white ring-1 ring-white/15 transition group-hover:translate-x-1 group-hover:bg-white/18"
            aria-hidden="true"
          >
            map
          </span>
        </Link>
      ) : null}
    </section>
  );
}
