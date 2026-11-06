"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { Topbar } from "@/components/layout/topbar";
import { AlertBanner } from "@/components/ui/alert-banner";
import { SyncButton } from "@/components/ui/sync-button";
import { AlertTriangleIcon, ChevronRightIcon, FolderIcon, SearchIcon, UserIcon } from "@/components/ui/icons";
import { hasSectionAccess } from "@/lib/section-access";
import type { DashboardSummary, EffectivePermission, NasUser, Share } from "@/types/api";

import { useAccessiDashboardRows, useAccessiPageState } from "./use-accessi-page-state";

type SessionNoticeProps = { badge: string; title: string; description: string; loadError: string | null };

function SessionNotice({ badge, title, description, loadError }: SessionNoticeProps) {
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="mb-2 inline-flex rounded-full bg-[#EAF3E8] px-3 py-1 text-xs font-medium text-[#1D4E35]">
          {badge}
        </p>
        <h1 className="page-heading">{title}</h1>
        <p className="mt-2 text-sm text-gray-500">{description}</p>
        <p className={`mt-4 text-sm ${loadError ? "text-red-600" : "text-gray-500"}`}>
          {loadError ?? "Accedi per caricare i dati reali dal backend."}
        </p>
        <Link className="btn-primary mt-6" href="/login">
          Vai al login
        </Link>
      </section>
    </main>
  );
}

type DashboardOverviewProps = { summary: DashboardSummary; permissions: EffectivePermission[]; deniedCount: number };

function DashboardOverview({ summary, permissions, deniedCount }: DashboardOverviewProps) {
  return (
    <>
      {summary.reviews > 0 ? (
        <AlertBanner
          icon={<AlertTriangleIcon className="h-4 w-4" />}
          title={`${summary.reviews} review in attesa`}
          action={
            <Link
              href="/nas-control/reviews"
              className="rounded-md bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-700 transition hover:bg-amber-200"
            >
              Vai alle review
            </Link>
          }
        >
          Permessi da validare dai responsabili di settore. Lo stato corrente e pronto per il triage operativo.
        </AlertBanner>
      ) : null}

      <ModuleWorkspaceHero
        badge={
          <>
            <FolderIcon className="h-3.5 w-3.5" />
            Workspace NAS Control
          </>
        }
        title="Controllo centralizzato di utenti, share e permessi effettivi."
        description="Vista sintetica dell’ultimo snapshot sincronizzato: chi accede a cosa, regole deny e review in coda."
        actions={
          <ModuleWorkspaceNoticeCard
            title="Sincronizzazione"
            description="Usa “Apri Sync” in alto per avviare o monitorare i job; i numeri qui si aggiornano al completamento dello snapshot."
          />
        }
      >
        <ModuleWorkspaceKpiRow>
          <ModuleWorkspaceKpiTile label="Utenti NAS" variant="emerald" value={summary.nas_users} hint="dominio audit" />
          <ModuleWorkspaceKpiTile label="Cartelle" value={summary.shares} hint="share nello snapshot" />
          <ModuleWorkspaceKpiTile label="Permessi" variant="emerald" value={permissions.length} hint="effettivi persistiti" />
          <ModuleWorkspaceKpiTile
            label="Deny"
            variant={deniedCount > 0 ? "amber" : "default"}
            value={deniedCount}
            hint="regole negate attive"
          />
        </ModuleWorkspaceKpiRow>
      </ModuleWorkspaceHero>

      <p className="text-sm text-gray-500">
        Gli snapshot mostrati in GAIA sono snapshot interni della piattaforma, generati durante la sincronizzazione, non snapshot nativi del NAS Synology.
      </p>
    </>
  );
}

type RecentItemLinkProps = { href: string; icon: ReactNode; title: string; subtitle: string };

function RecentItemLink({ href, icon, title, subtitle }: RecentItemLinkProps) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-lg border border-gray-100 px-3 py-3 transition hover:border-gray-200 hover:bg-gray-50"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#D3EAD4] text-[#1D4E35]">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-gray-900">{title}</p>
        <p className="truncate text-xs text-gray-400">{subtitle}</p>
      </div>
      <ChevronRightIcon className="h-4 w-4 text-gray-300" />
    </Link>
  );
}

type RecentItemsGridProps = { canAccessUsersSection: boolean; recentUsers: NasUser[]; recentShares: Share[] };

function RecentItemsGrid({ canAccessUsersSection, recentUsers, recentShares }: RecentItemsGridProps) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <article className="panel-card">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="section-title">Utenti recenti con accesso</p>
            <p className="section-copy">Ultimi utenti presenti nel dominio sincronizzato.</p>
          </div>
          {canAccessUsersSection ? (
            <Link href="/nas-control/users" className="shrink-0 text-sm font-medium text-[#1D4E35]">
              Tutti gli utenti
            </Link>
          ) : (
            <span className="text-sm font-medium text-gray-400">Accesso riservato</span>
          )}
        </div>
        <div className="space-y-3">
          {canAccessUsersSection ? (
            recentUsers.map((user) => (
              <RecentItemLink
                key={user.id}
                href={`/nas-control/users/${user.id}`}
                icon={<UserIcon className="h-5 w-5" />}
                title={user.username}
                subtitle={user.full_name ?? "Nome non disponibile"}
              />
            ))
          ) : (
            <div className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-sm text-gray-500">
              La sezione utenti e visibile solo per admin, super admin o utenti abilitati.
            </div>
          )}
        </div>
      </article>

      <article className="panel-card">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="section-title">Cartelle condivise</p>
            <p className="section-copy">Share pronte per verifica permessi e review.</p>
          </div>
          <Link href="/nas-control/shares" className="shrink-0 text-sm font-medium text-[#1D4E35]">
            Tutte le cartelle
          </Link>
        </div>
        <div className="space-y-3">
          {recentShares.map((share) => (
            <RecentItemLink
              key={share.id}
              href={`/nas-control/shares/${share.id}`}
              icon={<FolderIcon className="h-5 w-5" />}
              title={share.name}
              subtitle={share.path}
            />
          ))}
        </div>
      </article>
    </div>
  );
}

type RootShareWithUsers = { share: Share; accessibleUsers: string[] };

function RootSharesPanel({ recentRootSharesWithUsers }: { recentRootSharesWithUsers: RootShareWithUsers[] }) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="section-title">Cartelle principali e utenti con accesso</p>
          <p className="section-copy">Share root dell’ultimo snapshot con utenti che possono accedere al ramo.</p>
        </div>
        <Link href="/nas-control/effective-permissions" className="text-sm font-medium text-[#1D4E35]">
          Apri vista completa
        </Link>
      </div>

      {recentRootSharesWithUsers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-8 text-center">
          <SearchIcon className="mx-auto h-5 w-5 text-gray-300" />
          <p className="mt-3 text-sm font-medium text-gray-900">Nessuna cartella disponibile</p>
          <p className="mt-1 text-sm text-gray-500">Esegui una sincronizzazione per popolare l’ultimo snapshot.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {recentRootSharesWithUsers.map(({ share, accessibleUsers }) => (
            <div key={share.id} className="rounded-xl border border-gray-100 bg-white px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{share.name}</p>
                  <p className="truncate text-xs text-gray-400">{share.path}</p>
                </div>
                <Link href={`/nas-control/shares/${share.id}`} className="text-sm font-medium text-[#1D4E35]">
                  Apri
                </Link>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {accessibleUsers.length > 0 ? (
                  accessibleUsers.slice(0, 8).map((username) => (
                    <span
                      key={`${share.id}-${username}`}
                      className="inline-flex items-center rounded-full bg-[#EAF3E8] px-2.5 py-1 text-xs font-medium text-[#1D4E35]"
                    >
                      {username}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-500">
                    Nessun accesso rilevato
                  </span>
                )}
                {accessibleUsers.length > 8 ? (
                  <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-500">
                    +{accessibleUsers.length - 8} altri
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

export default function AccessiPage() {
  const router = useRouter();
  const state = useAccessiPageState(router);
  const rows = useAccessiDashboardRows(state.users, state.shares, state.permissions);
  const deniedCount = state.permissions.filter((item) => item.is_denied).length;
  const canAccessUsersSection = hasSectionAccess(state.grantedSectionKeys, "accessi.users");

  if (state.isCheckingSession) {
    return (
      <SessionNotice
        badge="Reindirizzamento"
        title="Verifica sessione"
        description="Controllo credenziali locali e connessione al backend."
        loadError={state.loadError}
      />
    );
  }

  if (!state.currentUser) {
    return (
      <SessionNotice
        badge="Accesso richiesto"
        title="NAS Control"
        description="Effettua il login per consultare utenti, share e permessi effettivi."
        loadError={state.loadError}
      />
    );
  }

  const hasNasModule = state.currentUser.enabled_modules.includes("accessi");

  if (!hasNasModule) {
    return (
      <AppShell
        currentUser={state.currentUser}
        onLogout={state.handleLogout}
        reviewBadge={state.summary.reviews}
        userBadge={state.summary.nas_users}
        grantedSectionKeys={state.grantedSectionKeys}
      >
        <Topbar pageTitle="Dashboard" />
        <section className="page-body">
          <article className="panel-card">
            <p className="text-sm font-medium text-red-700">Accesso non autorizzato</p>
            <p className="mt-2 text-sm text-gray-600">
              Il tuo account non ha il modulo NAS Control abilitato.
            </p>
          </article>
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell
      currentUser={state.currentUser}
      onLogout={state.handleLogout}
      reviewBadge={state.summary.reviews}
      userBadge={state.summary.nas_users}
      grantedSectionKeys={state.grantedSectionKeys}
    >
      <Topbar
        pageTitle="Dashboard"
        actions={<SyncButton label="Apri Sync" onClick={() => router.push("/nas-control/sync")} />}
      />

      <section className="page-body">
        <div className="page-stack">
          <DashboardOverview summary={state.summary} permissions={state.permissions} deniedCount={deniedCount} />

          <RecentItemsGrid
            canAccessUsersSection={canAccessUsersSection}
            recentUsers={rows.recentUsers}
            recentShares={rows.recentShares}
          />

          <RootSharesPanel recentRootSharesWithUsers={rows.recentRootSharesWithUsers} />
        </div>
      </section>
    </AppShell>
  );
}
