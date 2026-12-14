"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";

import { ChevronRightIcon, ServerIcon } from "@/components/ui/icons";
import {
  getActivePlatformModule,
  getVisiblePlatformModules,
} from "@/components/layout/navigation";
import { cn } from "@/lib/cn";
import type { CurrentUser } from "@/types/api";

type PlatformSidebarProps = {
  currentModuleLabel: string;
  currentUser: CurrentUser;
};

export function PlatformSidebar({ currentModuleLabel, currentUser }: PlatformSidebarProps) {
  const pathname = usePathname();
  const [isModuleSwitcherOpen, setIsModuleSwitcherOpen] = useState(false);
  const visiblePlatformModules = useMemo(() => getVisiblePlatformModules(currentUser), [currentUser]);
  const activePlatformModule = useMemo(
    () => getActivePlatformModule(pathname, currentUser),
    [pathname, currentUser],
  );
  const ActiveModuleIcon = activePlatformModule?.icon || ServerIcon;

  return (
    <>
      <div className="border-b border-gray-100 px-4 py-5 md:hidden">
        <div className="mb-3 flex w-fit items-center gap-2 rounded-lg bg-[#1D4E35] px-3 py-2 text-white">
          <ServerIcon className="h-4 w-4" />
          <span className="text-xs font-medium tracking-wide">GAIA</span>
        </div>
        <p className="text-sm font-medium leading-tight text-gray-800">Consorzio di Bonifica</p>
        <p className="text-xs text-gray-600">dell&apos;Oristanese</p>
      </div>

      <nav className="px-2 py-3 md:py-0">
        <div className="mx-2 mb-3 border-b border-gray-100 pb-3 md:hidden">
          <Link
            href="/"
            className="inline-flex rounded-lg px-2.5 py-2 text-xs font-medium tracking-wide text-gray-500 transition hover:bg-gray-50 hover:text-gray-800"
          >
            ← Home GAIA
          </Link>
        </div>

        <p className="px-2 pb-1 text-[10px] font-medium uppercase tracking-widest text-gray-600 md:hidden">
          Modulo attivo
        </p>
        <div className="px-2 md:hidden">
          <button
            type="button"
            onClick={() => setIsModuleSwitcherOpen((currentValue) => !currentValue)}
            className="flex w-full items-center gap-2 rounded-xl border border-[#8CB39D] bg-[#EAF3E8] px-3 py-2.5 text-left text-sm text-[#1D4E35] shadow-[0_1px_0_rgba(29,78,53,0.04)] transition hover:bg-[#E3EFE1]"
          >
            <ActiveModuleIcon className="h-4 w-4 shrink-0" />
            <span className="flex-1 font-medium">{activePlatformModule?.label || currentModuleLabel}</span>
            <ChevronRightIcon className={cn("h-4 w-4 shrink-0 transition-transform", isModuleSwitcherOpen ? "rotate-90" : undefined)} />
          </button>

          {isModuleSwitcherOpen ? (
            <div className="mt-2 space-y-1 rounded-xl border border-gray-100 bg-gray-50 p-2">
              {visiblePlatformModules.map(({ href, aliases = [], label, icon: Icon }) => {
                const isActive =
                  pathname === href ||
                  pathname.startsWith(`${href}/`) ||
                  aliases.some((alias) => pathname === alias || pathname.startsWith(`${alias}/`));
                return (
                  <Link
                    key={href}
                    href={href}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors",
                      isActive
                        ? "bg-white font-medium text-[#1D4E35] shadow-sm"
                        : "text-gray-500 hover:bg-white hover:text-gray-800",
                    )}
                    onClick={() => setIsModuleSwitcherOpen(false)}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{label}</span>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>
      </nav>
    </>
  );
}
