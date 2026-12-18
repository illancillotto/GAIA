"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Topbar } from "@/components/layout/topbar";
import { useModuleSession } from "@/lib/use-module-session";
import type { CurrentUser } from "@/types/api";

type OperazioniModulePageProps = {
  title: string;
  description: string;
  /** Non più mostrato: il titolo della pagina basta. Resta per compatibilità con le pagine che lo passano. */
  breadcrumb?: string;
  actions?: ReactNode;
  children: (context: { token: string; currentUser: CurrentUser; grantedSectionKeys: string[] }) => ReactNode;
};

export function OperazioniModulePage({
  title,
  description,
  actions,
  children,
}: OperazioniModulePageProps) {
  const [isEmbedded, setIsEmbedded] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setIsEmbedded(params.get("embedded") === "1");
  }, []);

  const { token, currentUser, grantedSectionKeys, loadError, isCheckingSession, logout: handleLogout } =
    useModuleSession();

  if (isCheckingSession || !currentUser || !token) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <p className="mb-2 inline-flex rounded-full bg-[#EAF3E8] px-3 py-1 text-xs font-medium text-[#1D4E35]">
            Accesso richiesto
          </p>
          <h1 className="page-heading">{title}</h1>
          <p className="mt-2 text-sm text-gray-500">{description}</p>
          <p className={`mt-4 text-sm ${loadError ? "text-red-600" : "text-gray-500"}`}>
            {loadError ?? "Controllo credenziali locali e modulo GAIA Operazioni."}
          </p>
          <Link className="btn-primary mt-6" href="/login">
            Vai al login
          </Link>
        </section>
      </main>
    );
  }

  const hasOperazioniModule = currentUser.enabled_modules.includes("operazioni");

  if (isEmbedded) {
    return hasOperazioniModule ? (
      <main className="min-h-full bg-white p-4">
        <div className="page-stack">{children({ token, currentUser, grantedSectionKeys })}</div>
      </main>
    ) : (
      <section className="min-h-full bg-white p-6">
        <article className="rounded-xl border border-red-100 bg-red-50 p-5">
          <p className="text-sm font-medium text-red-700">Accesso non autorizzato</p>
          <p className="mt-2 text-sm text-gray-600">Il tuo account non ha il modulo GAIA Operazioni abilitato.</p>
        </article>
      </section>
    );
  }

  return (
    <AppShell currentUser={currentUser} onLogout={handleLogout} grantedSectionKeys={grantedSectionKeys}>
      <Topbar pageTitle={title} titleInPage />
      <section className="page-body">
        <PageHeader title={title} description={description} actions={actions} />
        {hasOperazioniModule ? (
          <div className="page-stack">{children({ token, currentUser, grantedSectionKeys })}</div>
        ) : (
          <article className="panel-card">
            <p className="text-sm font-medium text-red-700">Accesso non autorizzato</p>
            <p className="mt-2 text-sm text-gray-600">
              Il tuo account non ha il modulo GAIA Operazioni abilitato.
            </p>
          </article>
        )}
      </section>
    </AppShell>
  );
}
