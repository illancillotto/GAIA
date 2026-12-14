"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { useAppShellContext } from "@/components/layout/app-shell-context";
import { GaiaTopBar } from "@/components/layout/gaia-top-bar";

export function ShellTopBar({ search }: { search?: ReactNode }) {
  const { currentUser, onLogout, openMobileSidebar } = useAppShellContext();
  const pathname = usePathname();

  return currentUser ? (
    <GaiaTopBar
      currentUser={currentUser}
      pathname={pathname}
      onLogout={onLogout}
      search={search}
      onOpenNavigation={openMobileSidebar}
    />
  ) : null;
}
