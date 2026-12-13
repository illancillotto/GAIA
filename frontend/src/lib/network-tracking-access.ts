import type { CurrentUser } from "@/types/api";

// Il tracking rete (soggetti tracciati, watchlist, segnali VPN/proxy e timeline ARP)
// e riservato ad admin e super_admin, come le route backend corrispondenti.
export function canAccessNetworkTracking(currentUser: Pick<CurrentUser, "role"> | null): boolean {
  return currentUser?.role === "admin" || currentUser?.role === "super_admin";
}
