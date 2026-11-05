"use client";

import { useEffect, useState } from "react";

import { usePresenceHeartbeat } from "@/lib/use-presence-heartbeat";
import type { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import {
  emptyHomeDashboardData,
  loadHomeDashboardData,
  type HomeDashboardData,
} from "@/app/home-dashboard-data";

type HomeSession = ReturnType<typeof useSessionBootstrap>;

export function useHomePageState(
  session: HomeSession,
  currentUser: HomeSession["currentUser"],
  grantedSectionKeys: HomeSession["grantedSectionKeys"],
) {
  const [homeData, setHomeData] = useState<HomeDashboardData>(emptyHomeDashboardData);
  const [showAllMobileModules, setShowAllMobileModules] = useState(false);

  usePresenceHeartbeat({ enabled: Boolean(currentUser) });

  useEffect(() => {
    if (session.status !== "ready" || !session.token || !session.currentUser) {
      return;
    }

    void loadHomeDashboardData(session.token, session.currentUser, grantedSectionKeys).then(setHomeData);
  }, [grantedSectionKeys, session.currentUser, session.status, session.token]);

  function handleLogout(): void {
    setHomeData(emptyHomeDashboardData);
    session.logout();
  }

  return {
    homeData,
    showAllMobileModules,
    setShowAllMobileModules,
    handleLogout,
  };
}
