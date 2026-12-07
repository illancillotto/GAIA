"use client";

import Link from "next/link";

import { useAppShellContext } from "@/components/layout/app-shell-context";

export function AvvisoRegisterLink({ avvisoId, newTab }: { avvisoId: string; newTab: boolean }) {
  const { grantedSectionKeys } = useAppShellContext();
  if (!grantedSectionKeys.includes("ruolo.tributi.view")) return null;
  return (
    <Link
      href={`/ruolo/tributi/registro-avvisi?avviso=${avvisoId}`}
      target={newTab ? "_blank" : undefined}
      className="btn-secondary inline-flex"
    >
      Vedi notifiche e recupero di questo avviso
    </Link>
  );
}
