"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  getVisiblePlatformModules,
  type NavigationItem,
} from "@/components/layout/navigation";
import type { CurrentUser } from "@/types/api";
import { useAppShellContext } from "@/components/layout/app-shell-context";

type DesktopNavigationLinkProps = {
  item: NavigationItem;
  pathname: string;
  locHash: string;
};

export function isNavigationItemActive(item: NavigationItem, pathname: string, locHash: string): boolean {
  const aliases = item.aliases ?? [];
  const match = item.match ?? "exact";
  const hashIndex = item.href.indexOf("#");
  const baseHref = hashIndex >= 0 ? item.href.slice(0, hashIndex) : item.href;
  const requiredHash = hashIndex >= 0 ? item.href.slice(hashIndex) : null;
  const aliasBases = aliases.map((alias) => {
    const aliasHashIndex = alias.indexOf("#");
    return aliasHashIndex >= 0 ? alias.slice(0, aliasHashIndex) : alias;
  });

  const pathMatches =
    match === "prefix"
      ? pathname === baseHref ||
        pathname.startsWith(`${baseHref}/`) ||
        aliasBases.some((aliasBase) => pathname === aliasBase || pathname.startsWith(`${aliasBase}/`))
      : pathname === baseHref || aliasBases.includes(pathname);

  if (requiredHash) {
    return pathMatches && locHash === requiredHash;
  }
  if (item.inactiveWhenHash) {
    return pathMatches && locHash !== item.inactiveWhenHash;
  }
  return pathMatches;
}

function DesktopNavigationLink({
  item,
  pathname,
  locHash,
}: DesktopNavigationLinkProps) {
  const isActive = isNavigationItemActive(item, pathname, locHash);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={isActive ? "location" : undefined}
      className="inline-flex min-h-11 shrink-0 items-center md:min-h-0 gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-gray-300 hover:text-gray-900 aria-[current=location]:border-[#8CB39D] aria-[current=location]:bg-[#EAF3E8] aria-[current=location]:text-[#1D4E35]"
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="whitespace-nowrap">{item.label}</span>
    </Link>
  );
}

export function DesktopTopNavigation() {
  const { currentUser } = useAppShellContext();
  const pathname = usePathname();
  const [locHash, setLocHash] = useState("");

  useEffect(() => {
    const sync = () => setLocHash(window.location.hash);
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  return currentUser ? (
    <PlatformModuleNavigation currentUser={currentUser} pathname={pathname} locHash={locHash} />
  ) : null;
}

export function PlatformModuleNavigation({ currentUser, pathname, locHash = "" }: {
  currentUser: CurrentUser;
  pathname: string;
  locHash?: string;
}) {
  const platformModules = getVisiblePlatformModules(currentUser);
  const menuRef = useRef<HTMLElement>(null);

  useEffect(function centerActiveModule() {
    const menu = menuRef.current!;
    const active = menu.querySelector<HTMLElement>('[aria-current="location"]');
    if (active) {
      menu.scrollLeft = active.offsetLeft - (menu.clientWidth - active.offsetWidth) / 2;
    }
  }, [currentUser, pathname, locHash]);

  return (
    <nav
      aria-label="Moduli GAIA"
      ref={menuRef}
      className="relative flex min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain bg-white px-4 py-1 md:px-7 md:py-2"
    >
      {platformModules.map(({ href, label, icon, aliases }) => (
        <DesktopNavigationLink
          key={href}
          item={{ href, label, icon, aliases, match: "prefix" }}
          pathname={pathname}
          locHash={locHash}
        />
      ))}
    </nav>
  );
}
