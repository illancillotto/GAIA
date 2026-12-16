"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

export const ADMIN_ROLES = ["admin", "super_admin"];

/** Porta altrove chi non è amministratore. La sessione mancante resta gestita da ProtectedPage. */
export function AdminOnlyRedirect({ to, children }: { to: string; children: ReactNode }) {
  const router = useRouter();
  const { currentUser } = useSessionBootstrap();
  const mustLeave = currentUser != null && !ADMIN_ROLES.includes(currentUser.role);

  useEffect(() => {
    if (mustLeave) router.replace(to);
  }, [mustLeave, router, to]);

  return mustLeave ? null : children;
}
