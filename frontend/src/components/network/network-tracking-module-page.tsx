"use client";

import type { ComponentProps, ReactNode } from "react";

import { NetworkModulePage } from "@/components/network/network-module-page";
import { Badge } from "@/components/ui/badge";
import { canAccessNetworkTracking } from "@/lib/network-tracking-access";

type NetworkTrackingModulePageProps = ComponentProps<typeof NetworkModulePage> & {
  fallback?: ReactNode;
};

function NetworkTrackingAdminNotice() {
  return (
    <article className="panel-card">
      <Badge variant="danger">Admin richiesto</Badge>
      <h3 className="mt-3 text-lg font-semibold text-gray-950">Tracking rete riservato agli amministratori</h3>
      <p className="mt-2 text-sm text-gray-600">
        Soggetti tracciati, watchlist e segnali VPN / proxy sono visibili solo ad admin e super admin.
      </p>
    </article>
  );
}

export function NetworkTrackingModulePage({
  children,
  fallback = <NetworkTrackingAdminNotice />,
  ...pageProps
}: NetworkTrackingModulePageProps) {
  return (
    <NetworkModulePage {...pageProps}>
      {(context) => (canAccessNetworkTracking(context.currentUser) ? children(context) : fallback)}
    </NetworkModulePage>
  );
}
