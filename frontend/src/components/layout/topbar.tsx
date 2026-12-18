import Link from "next/link";
import type { ReactNode } from "react";

import { useAppShellContext } from "@/components/layout/app-shell-context";
import { ShellTopBar } from "@/components/layout/desktop-top-navigation";
import { OperationalSearchBox } from "@/components/search/operational-search-box";

type TopbarProps = {
  pageTitle: string;
  breadcrumb?: string;
  breadcrumbItems?: BreadcrumbItem[];
  actions?: ReactNode;
  /** La pagina mostra già titolo e azioni nella sua intestazione: qui resta solo il percorso, se c'è. */
  titleInPage?: boolean;
};

export type BreadcrumbItem = { label: string; href?: string };

function TopbarPagePath({ pageTitle, breadcrumb, items = [] }: {
  pageTitle: string;
  breadcrumb?: string;
  items?: BreadcrumbItem[];
}) {
  if (items.length) {
    return <nav aria-label="Percorso pagina" className="flex min-w-0 items-center gap-1.5 text-xs text-gray-600">{items.map((item, index) => <span className="flex min-w-0 items-center gap-1.5" key={`${item.label}-${index}`}>{index ? <span aria-hidden="true">/</span> : null}{item.href ? <Link className="relative z-10 inline-flex min-h-11 cursor-pointer items-center pointer-events-auto truncate underline-offset-4 hover:text-gray-900 hover:underline md:inline-flex md:min-h-9" href={item.href}>{item.label}</Link> : <span aria-current="page" className="truncate font-medium text-gray-900">{item.label}</span>}</span>)}</nav>;
  }
  return <><h1 className="min-w-0 shrink truncate text-sm font-medium text-gray-900">{pageTitle}</h1>{breadcrumb ? <span className="text-xs text-gray-600">/ {breadcrumb}</span> : null}</>;
}

function TopbarPageRow({ pageTitle, breadcrumb, items, actions, titleInPage }: {
  pageTitle: string;
  breadcrumb?: string;
  items?: BreadcrumbItem[];
  actions?: ReactNode;
  titleInPage: boolean;
}) {
  if (titleInPage && !items?.length) return null;
  return (
    <div className="flex min-h-[48px] flex-wrap items-center gap-3 px-4 pt-3 md:px-7">
      <TopbarPagePath breadcrumb={breadcrumb} items={items} pageTitle={pageTitle} />
      {actions && !titleInPage ? <div className="ml-auto flex min-w-0 items-center justify-end gap-3">{actions}</div> : null}
    </div>
  );
}

export function Topbar({ pageTitle, breadcrumb, breadcrumbItems, actions, titleInPage = false }: TopbarProps) {
  const { currentUser, grantedSectionKeys } = useAppShellContext();
  const search = currentUser ? (
    <OperationalSearchBox
      currentUser={currentUser}
      grantedSectionKeys={grantedSectionKeys}
      variant="compact"
      enableHotkey
      className="hidden w-full max-w-md min-[1100px]:block"
    />
  ) : null;

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-gray-100 bg-white">
        <ShellTopBar search={search} />
      </header>
      <TopbarPageRow pageTitle={pageTitle} breadcrumb={breadcrumb} items={breadcrumbItems} actions={actions} titleInPage={titleInPage} />
    </>
  );
}
